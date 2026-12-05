// Measures the load of the server around one step of the performance test. run.mjs calls it with
// @MODE@ = "start" before the step and "stop" after it.
//
// - JVM: the bytes allocated by all threads, the garbage collections, the heap, and the peak of the
//   old generation since "start".
// - JCR: Jackrabbit resets its counters every second into a time series of the last 60 seconds. "start"
//   runs a thread that adds each recorded second to a total, and "stop" waits for the second that holds
//   the end of the step, then returns the totals. The JCR queries come from Jackrabbit's list of popular
//   queries, which "start" empties.
//
// The window holds the probes' own work too; run.mjs measures it with empty steps and subtracts it.
import java.lang.management.ManagementFactory
import java.lang.management.MemoryType
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicLong
import org.apache.jackrabbit.api.stats.RepositoryStatistics
import org.jahia.services.content.JCRSessionFactory

def mode = "@MODE@"
def samplerKey = "org.jahia.modules.searchandreplace.performance.sampler"
def counters = ["QUERY_COUNT", "QUERY_DURATION", "SESSION_READ_COUNTER", "SESSION_WRITE_COUNTER",
                "BUNDLE_READ_COUNTER", "BUNDLE_WRITE_COUNTER", "BUNDLE_CACHE_MISS_COUNTER"]

String json(Object value) {
    if (value == null) {
        return "null"
    }
    if (value instanceof Number || value instanceof Boolean) {
        return value.toString()
    }
    if (value instanceof Map) {
        return "{" + value.collect { key, item -> json(key.toString()) + ":" + json(item) }.join(",") + "}"
    }
    if (value instanceof Collection) {
        return "[" + value.collect { json(it) }.join(",") + "]"
    }
    String text = value.toString().replace("\\", "\\\\").replace("\"", "\\\"").replaceAll(/[\x00-\x1f]/) { String c ->
        String.format("\\u%04x", (int) c.charAt(0))
    }
    return "\"" + text + "\""
}

Map jvm() {
    def threads = ManagementFactory.getThreadMXBean()
    long allocated = 0
    for (long id : threads.getAllThreadIds()) {
        long bytes = threads.getThreadAllocatedBytes(id)
        if (bytes > 0) {
            allocated += bytes
        }
    }
    long gcCount = 0
    long gcMs = 0
    ManagementFactory.getGarbageCollectorMXBeans().each { gc ->
        gcCount += Math.max(0L, gc.getCollectionCount())
        gcMs += Math.max(0L, gc.getCollectionTime())
    }
    def heap = ManagementFactory.getMemoryMXBean().getHeapMemoryUsage()
    return [allocatedBytes: allocated, gcCount: gcCount, gcMs: gcMs, heapUsedBytes: heap.getUsed(), heapMaxBytes: heap.getMax()]
}

// "G1 Old Gen", "PS Old Gen", "ZGC Old Generation", "Tenured Gen" (Serial GC); Shenandoah and single-generation ZGC have none.
def oldGeneration = ManagementFactory.getMemoryPoolMXBeans().find { it.getType() == MemoryType.HEAP && it.getName() =~ /Old|Tenured/ }
def repositoryContext = JCRSessionFactory.getInstance().getDefaultProvider().getRepository().getRepository().@context
def statistics = repositoryContext.getRepositoryStatistics()
def queryStat = repositoryContext.getStatManager().getQueryStat()

def previous = System.getProperties().remove(samplerKey)
if (previous != null) {
    previous.stop.set(true)
    previous.thread.join(2000)
}

if (mode == "start") {
    Map recorders = counters.collectEntries { [(it): statistics.getTimeSeries(RepositoryStatistics.Type.valueOf(it))] }
    Map totals = new ConcurrentHashMap()
    Map next = new ConcurrentHashMap()
    recorders.each { name, recorder ->
        totals[name] = new AtomicLong()
        next[name] = recorder.@seconds
    }
    def drain = { ->
        recorders.each { name, recorder ->
            synchronized (recorder) {
                long[] values = recorder.@valuePerSecond
                int last = recorder.@seconds % values.length
                int index = next[name]
                while (index != last) {
                    totals[name].addAndGet(Math.max(0L, values[index]))
                    index = (index + 1) % values.length
                }
                next[name] = last
            }
        }
    }
    def stop = new AtomicBoolean(false)
    def thread = new Thread({
        long deadline = System.currentTimeMillis() + 3_600_000L
        while (!stop.get() && System.currentTimeMillis() < deadline) {
            Thread.sleep(100)
            drain()
        }
    } as Runnable, "search-and-replace-performance-sampler")
    thread.setDaemon(true)
    thread.start()
    System.getProperties().put(samplerKey, [thread: thread, stop: stop, drain: drain, totals: totals])
    queryStat.clearPopularQueriesQueue()
    oldGeneration?.resetPeakUsage()
    return json(jvm())
}

def snapshot = jvm()
snapshot.oldPeakBytes = oldGeneration ? oldGeneration.getPeakUsage().getUsed() : null
if (previous == null) {
    snapshot.jcr = null
} else {
    // The second that holds the end of the step is recorded at most one second later.
    Thread.sleep(1200)
    previous.drain()
    snapshot.jcr = previous.totals.collectEntries { name, total -> [(name): total.get()] }
}
snapshot.queries = queryStat.getPopularQueries().collect { [count: it.getOccurrenceCount(), statement: it.getStatement().take(300)] }
return json(snapshot)
