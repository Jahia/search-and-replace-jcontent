// Generates the news of the performance test, in English and French, in batch folders under
// contents/perf-news. Writes the batches FIRST_BATCH to LAST_BATCH, and skips a batch already complete,
// so run.mjs can call it again to resume. Returns the number of batch folders, which may be more than
// written. The text depends on the news number only, so every run builds the same site. run.mjs
// replaces each token between at signs.
//
// Terms, for news number i:
//   "northwind"  in the title and the description, both languages, unless i % 10 == 9 (90 % of the news);
//   "zephyrine"  in the description, both languages, when i % 100 == 0 (1 %);
//   "NORTHWIND"  in the description, both languages, when i % 100 == 50 (1 %, the only upper-case spelling).
import groovy.transform.Field
import org.jahia.services.content.JCRCallback
import org.jahia.services.content.JCRTemplate

@Field final List<String> TOPICS_EN = ["a new mobile app", "the spring catalog", "a faster checkout",
        "the partner portal", "a greener supply chain", "the customer survey", "a redesigned website", "the annual summit"]
@Field final List<String> TOPICS_FR = ["une nouvelle application mobile", "le catalogue de printemps",
        "un paiement plus rapide", "le portail partenaires", "une chaîne logistique plus verte", "l'enquête clients",
        "un site web repensé", "le sommet annuel"]
@Field final List<String> SENTENCES_EN = [
        "Customers asked for shorter delivery times, and the logistics group answered with two new regional hubs.",
        "The pilot ran in three cities for six weeks before the board approved a wider launch.",
        "Feedback from the support desk shaped most of the changes, from the wording of the forms to the order of the steps.",
        "Every page of the release was reviewed for accessibility, with keyboard navigation tested on each screen.",
        "Sales teams can now share a draft offer with a customer and follow each comment in one place.",
        "The data team measured a clear drop in abandoned orders during the first month.",
        "Training sessions are planned for every office, and the recordings stay available on the intranet.",
        "Next quarter, the same approach will extend to the after-sales services and the spare parts shop."]
@Field final List<String> SENTENCES_FR = [
        "Les clients demandaient des délais de livraison plus courts, et la logistique a répondu avec deux nouveaux entrepôts régionaux.",
        "Le pilote a duré six semaines dans trois villes avant que le conseil n'approuve un lancement plus large.",
        "Les retours du support ont guidé la plupart des changements, du libellé des formulaires à l'ordre des étapes.",
        "Chaque page de la version a été revue pour l'accessibilité, avec la navigation au clavier testée sur chaque écran.",
        "Les commerciaux peuvent partager une offre en brouillon avec un client et suivre chaque commentaire au même endroit.",
        "L'équipe data a mesuré une nette baisse des commandes abandonnées pendant le premier mois.",
        "Des formations sont prévues dans chaque bureau, et les enregistrements restent disponibles sur l'intranet.",
        "Au prochain trimestre, la même démarche s'étendra au service après-vente et à la boutique de pièces détachées."]

String team(int i, String other) {
    return i % 10 == 9 ? other : "northwind"
}

String titleEn(int i) {
    return "Quarterly update " + i + ": the " + team(i, "harbor") + " team ships " + TOPICS_EN[i % TOPICS_EN.size()]
}

String titleFr(int i) {
    return "Point trimestriel " + i + " : l'équipe " + team(i, "harbor") + " livre " + TOPICS_FR[i % TOPICS_FR.size()]
}

String description(int i, List<String> sentences, String lead, String guest, String notice) {
    StringBuilder html = new StringBuilder("<p>").append(lead)
    for (int k = 0; k < 3; k++) {
        html.append(" ").append(sentences[(i + k * 3) % sentences.size()])
    }
    html.append("</p><p>")
    for (int k = 3; k < 6; k++) {
        html.append(sentences[(i + k * 3) % sentences.size()]).append(" ")
    }
    html.append("</p>")
    if (i % 100 == 0) {
        html.append("<p>").append(guest).append("</p>")
    }
    if (i % 100 == 50) {
        html.append("<p><strong>").append(notice).append("</strong></p>")
    }
    return html.toString()
}

String descEn(int i) {
    return description(i, SENTENCES_EN, "This update comes from the " + team(i, "harbor") + " team.",
            "Guest speaker: Zephyrine Okafor, head of design.", "NORTHWIND notice: the offices close early on Friday.")
}

String descFr(int i) {
    return description(i, SENTENCES_FR, "Cette mise à jour vient de l'équipe " + team(i, "harbor") + ".",
            "Invitée : Zephyrine Okafor, directrice du design.", "Avis NORTHWIND : les bureaux ferment tôt vendredi.")
}

java.util.Calendar newsDate(int i) {
    def date = java.util.Calendar.getInstance(java.util.TimeZone.getTimeZone("UTC"))
    date.clear()
    date.set(2016, 0, 1, 9, 0, 0)
    date.add(java.util.Calendar.DAY_OF_YEAR, i % 3650)
    return date
}

def siteKey = "@SITE@"
int firstBatch = @FIRST_BATCH@
int lastBatch = @LAST_BATCH@
int batchSize = @BATCH_SIZE@
def contentsPath = "/sites/" + siteKey + "/contents"
def rootPath = contentsPath + "/perf-news"
def template = JCRTemplate.getInstance()
long start = System.currentTimeMillis()
int created = 0
int skipped = 0

for (int b = firstBatch; b <= lastBatch; b++) {
    String folderName = String.format("batch-%03d", b)
    String folderPath = rootPath + "/" + folderName
    String lastNews = String.format("news-%06d", b * batchSize + batchSize - 1)
    boolean complete = template.doExecuteWithSystemSessionAsUser(null, "default", Locale.ENGLISH, { session ->
        if (!session.nodeExists(rootPath)) {
            session.getNode(contentsPath).addNode("perf-news", "jnt:contentFolder")
            session.save()
        }
        if (session.nodeExists(folderPath + "/" + lastNews + "/j:translation_fr")) {
            return true
        }
        if (session.nodeExists(folderPath)) {
            // A batch that an earlier run left half written: write it again.
            session.getNode(folderPath).remove()
            session.save()
        }
        def folder = session.getNode(rootPath).addNode(folderName, "jnt:contentFolder")
        for (int j = 0; j < batchSize; j++) {
            int i = b * batchSize + j
            def news = folder.addNode(String.format("news-%06d", i), "jnt:news")
            news.setProperty("jcr:title", titleEn(i))
            news.setProperty("desc", descEn(i))
            news.setProperty("date", newsDate(i))
        }
        session.save()
        return false
    } as JCRCallback)
    if (complete) {
        skipped++
        continue
    }
    template.doExecuteWithSystemSessionAsUser(null, "default", Locale.FRENCH, { session ->
        for (int j = 0; j < batchSize; j++) {
            int i = b * batchSize + j
            def news = session.getNode(folderPath + "/" + String.format("news-%06d", i))
            news.setProperty("jcr:title", titleFr(i))
            news.setProperty("desc", descFr(i))
        }
        session.save()
        return null
    } as JCRCallback)
    created++
}

long ms = System.currentTimeMillis() - start
int batches = template.doExecuteWithSystemSession({ session ->
    int count = 0
    def folders = session.getNode(rootPath).getNodes()
    while (folders.hasNext()) {
        if (folders.nextNode().getName().startsWith("batch-")) {
            count++
        }
    }
    return count
} as JCRCallback)

return "{\"created\":" + created + ",\"skipped\":" + skipped + ",\"batches\":" + batches + ",\"ms\":" + ms + "}"
