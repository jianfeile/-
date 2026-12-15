=== PZ Wedding — Site ===
Requires at least: 6.0
Tested up to: 6.9
Requires PHP: 7.4
Stable tag: 1.0.0
License: GPLv2 or later

Public pages of pzwedding.com, served as lean standalone HTML.

== What it does ==

* Serves the home page at / (French), /en/ and /zh/, with their own title, description, canonical URL, hreflang links, share card and structured data.
* Serves /confidentialite/, /en/privacy/ and /zh/privacy/. Serves /mentions-legales/ once the company details are filled in under Réglages → PZ Wedding.
* Stores quote requests in WordPress (menu "Demandes") and e-mails a notification. Requests are deleted automatically after three years.
* Redirects the addresses of the previous site (301) to the matching section of the new page.
* Hides user names from anonymous visitors (REST users endpoint, author archives, feeds, oEmbed, core user sitemap).
* Marks what remains of the previous site as noindex for anonymous visitors while it is active.
* Replaces the static /sitemap.xml on activation (the previous file is kept as sitemap.xml.pzw-bak and restored on deactivation).

== Rollback ==

Deactivate the plugin. WordPress then serves its own front page again, exactly as before installation. Quote requests and settings stay in the database, but while the plugin is inactive the requests are not visible in the admin and are no longer purged after three years: reactivate it, or delete it if the rollback is final.

== Deleting ==

Deleting the plugin (Plugins → Delete) permanently erases every stored quote request, the settings and the sitemap backup. Export the requests first (Tools → Export → Demandes de devis).

== Updating ==

Upload the new zip under Plugins → Add New → Upload and choose "Replace current with uploaded". Do not delete the plugin first: deleting erases the requests.

== Source ==

The files in pages/ and assets/ are generated (pages/*.php only return text; nothing in them is executed). Sources and the build script live in the project repository (pzwedding-redesign/site-plugin).

== Credits ==

Fonts: Bodoni Moda, Figtree, Noto Serif SC — SIL Open Font License 1.1 (see assets/fonts/OFL-*.txt).
Mood photographs: Unsplash (unsplash.com/license).
