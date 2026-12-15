<?php
/**
 * Plugin Name:       PZ Wedding — Site
 * Description:       Pages publiques de PZ Wedding (accueil en français, anglais et chinois, confidentialité, mentions légales), demandes de devis enregistrées dans WordPress, redirections des anciennes adresses. Désactiver l'extension rétablit le site précédent (demandes conservées) ; la supprimer efface les demandes.
 * Version:           1.0.0
 * Requires at least: 6.0
 * Requires PHP:      7.4
 * Author:            PZ Wedding
 * License:           GPL-2.0-or-later
 * Text Domain:       pz-wedding-site
 *
 * @package PZ_Wedding_Site
 */

defined( 'ABSPATH' ) || exit;

if ( defined( 'PZWS_VERSION' ) ) {
	return; // Already loaded (a second copy of the plugin in another folder).
}

define( 'PZWS_VERSION', '1.0.0' );
define( 'PZWS_FILE', __FILE__ );
define( 'PZWS_DIR', plugin_dir_path( __FILE__ ) );

require_once PZWS_DIR . 'inc/settings.php';
require_once PZWS_DIR . 'inc/render.php';
require_once PZWS_DIR . 'inc/router.php';
require_once PZWS_DIR . 'inc/leads.php';
require_once PZWS_DIR . 'inc/hardening.php';
require_once PZWS_DIR . 'inc/sitemap.php';

register_activation_hook( __FILE__, 'pzws_activate' );
register_deactivation_hook( __FILE__, 'pzws_deactivate' );

/**
 * Activation: schedule the retention job and publish the sitemap.
 */
function pzws_activate() {
	if ( ! wp_next_scheduled( 'pzws_daily' ) ) {
		wp_schedule_event( time() + HOUR_IN_SECONDS, 'daily', 'pzws_daily' );
	}
	pzws_sitemap_install();
}

/**
 * Deactivation: undo everything that lives outside the plugin folder.
 * Stored quote requests and settings are kept.
 */
function pzws_deactivate() {
	wp_clear_scheduled_hook( 'pzws_daily' );
	pzws_sitemap_restore();
}
