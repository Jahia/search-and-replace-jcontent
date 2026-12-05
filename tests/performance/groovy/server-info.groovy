// Describes the server under test for the report: versions, heap, processors, the module's active bundle and the
// size of the site. Runs a full garbage collection first, so the heap it reports is the live heap.
// run.mjs replaces @SITE@.
import java.lang.management.ManagementFactory
import org.jahia.osgi.FrameworkService
import org.jahia.services.content.JCRCallback
import org.jahia.services.content.JCRTemplate
import org.osgi.framework.Bundle

def siteKey = "@SITE@"

String json(Object value) {
    if (value == null) {
        return "null"
    }
    if (value instanceof Number || value instanceof Boolean) {
        return value.toString()
    }
    String text = value.toString().replace("\\", "\\\\").replace("\"", "\\\"").replaceAll(/[\x00-\x1f]/) { String c ->
        String.format("\\u%04x", (int) c.charAt(0))
    }
    return "\"" + text + "\""
}

System.gc()
def heap = ManagementFactory.getMemoryMXBean().getHeapMemoryUsage()
def bundles = FrameworkService.getBundleContext().getBundles().findAll { it.getSymbolicName() == "search-and-replace" }
def bundle = bundles.find { it.getState() == Bundle.ACTIVE }
def bundleStates = [1: "UNINSTALLED", 2: "INSTALLED", 4: "RESOLVED", 8: "STARTING", 16: "STOPPING", 32: "ACTIVE"]

long siteNodes = JCRTemplate.getInstance().doExecuteWithSystemSession({ session ->
    if (!session.nodeExists("/sites/" + siteKey)) {
        return -1L
    }
    def query = session.getWorkspace().getQueryManager().createQuery(
            "SELECT * FROM [nt:base] AS n WHERE ISDESCENDANTNODE(n, '/sites/" + siteKey + "')", "JCR-SQL2")
    def rows = query.execute().getRows()
    long count = 0
    while (rows.hasNext()) {
        rows.nextRow()
        count++
    }
    return count
} as JCRCallback)

def info = [
        jahia          : org.jahia.bin.Jahia.getFullProductVersion(),
        java           : System.getProperty("java.vendor") + " " + System.getProperty("java.version"),
        gc             : ManagementFactory.getGarbageCollectorMXBeans()*.getName().join(", "),
        processors     : Runtime.getRuntime().availableProcessors(),
        heapMaxBytes   : heap.getMax(),
        heapLiveBytes  : heap.getUsed(),
        moduleVersion  : bundle ? bundle.getVersion().toString() : null,
        moduleState    : bundle ? "ACTIVE" : (bundles.collect { it.getVersion().toString() + " " + bundleStates[it.getState()] }.join(", ") ?: null),
        moduleBuilt    : bundle?.getHeaders()?.get("Bnd-LastModified") ? new Date(bundle.getHeaders().get("Bnd-LastModified") as long).format("yyyy-MM-dd HH:mm 'UTC'", java.util.TimeZone.getTimeZone("UTC")) : null,
        siteNodes      : siteNodes
]
return "{" + info.collect { key, value -> json(key) + ":" + json(value) }.join(",") + "}"
