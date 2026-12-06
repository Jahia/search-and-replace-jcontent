// Creates the site of the performance test and its editor, once: a second run finds both and sets the
// password again. run.mjs replaces each @...@ token; the password arrives in base64.
import org.jahia.registries.ServicesRegistry
import org.jahia.services.content.JCRCallback
import org.jahia.services.content.JCRSessionFactory
import org.jahia.services.content.JCRTemplate
import org.jahia.services.sites.SiteCreationInfo
import org.jahia.services.usermanager.JahiaUserManagerService

def siteKey = "@SITE@"
def templateSet = "@TEMPLATE_SET@"
def username = "@USER@"
def password = new String("@PASSWORD_BASE64@".decodeBase64(), "UTF-8")

def users = JahiaUserManagerService.getInstance()
def root = users.lookupRootUser().getJahiaUser()
def sessionFactory = JCRSessionFactory.getInstance()
def previousUser = sessionFactory.getCurrentUser()
// addSite fails with "Null thread user" without a current user.
sessionFactory.setCurrentUser(root)
try {
    JCRTemplate.getInstance().doExecuteWithSystemSession({ session ->
        if (!session.nodeExists("/sites/" + siteKey)) {
            def info = SiteCreationInfo.builder().siteKey(siteKey).serverName(siteKey + ".localhost")
                    .title("Search and replace performance").templateSet(templateSet)
                    .modulesToDeploy(["search-and-replace", "news"] as String[]).locale("en").siteAdmin(root).build()
            ServicesRegistry.getInstance().getJahiaSitesService().addSite(info, session)
        }
        return null
    } as JCRCallback)
} finally {
    sessionFactory.setCurrentUser(previousUser)
}

// A session of its own: the session that called addSite does not see the site.
JCRTemplate.getInstance().doExecuteWithSystemSession({ session ->
    def site = session.getNode("/sites/" + siteKey)
    site.setProperty("j:languages", ["en", "fr"] as String[])
    site.setProperty("j:mandatoryLanguages", ["en"] as String[])
    site.setProperty("j:inactiveLanguages", [] as String[])
    site.setProperty("j:inactiveLiveLanguages", [] as String[])

    if (users.lookupUser(username, session) == null) {
        def properties = new java.util.Properties()
        properties.put("j:firstName", "Performance")
        properties.put("j:lastName", "Editor")
        users.createUser(username, password, properties, session)
    }
    session.save()
    return null
} as JCRCallback)

// A user is refused at login until its password is set again in a later session (Jahia 8.2.4).
JCRTemplate.getInstance().doExecuteWithSystemSession({ session ->
    users.lookupUser(username, session).setPassword(password)
    session.getNode("/sites/" + siteKey).grantRoles("u:" + username, ["site-administrator"] as Set)
    session.save()
    return null
} as JCRCallback)

return "site=" + siteKey + " user=" + username
