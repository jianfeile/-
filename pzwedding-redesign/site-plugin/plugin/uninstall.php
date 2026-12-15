<?php
/**
 * Runs when the plugin is deleted from the Plugins screen (not on deactivation,
 * and not when a new zip replaces the current version).
 *
 * Erases the personal data the plugin collected, and its settings.
 *
 * @package PZ_Wedding_Site
 */

defined( 'WP_UNINSTALL_PLUGIN' ) || exit;

global $wpdb;

// Quote requests, in batches. wp_delete_post() also removes their meta and revisions.
do {
	// phpcs:ignore WordPress.DB.DirectDatabaseQuery
	$ids     = $wpdb->get_col( $wpdb->prepare( "SELECT ID FROM {$wpdb->posts} WHERE post_type = %s LIMIT 200", 'pzws_lead' ) );
	$deleted = 0;
	foreach ( $ids as $lead_id ) {
		if ( wp_delete_post( (int) $lead_id, true ) ) {
			++$deleted;
		}
	}
} while ( $deleted > 0 );

// Whatever could not be deleted that way (another plugin refusing the deletion) goes
// directly: the erasure promised to the client must not depend on anything else.
// phpcs:ignore WordPress.DB.DirectDatabaseQuery
$wpdb->query( $wpdb->prepare( "DELETE FROM {$wpdb->postmeta} WHERE post_id IN ( SELECT ID FROM ( SELECT ID FROM {$wpdb->posts} WHERE post_type = %s ) AS t )", 'pzws_lead' ) );
// phpcs:ignore WordPress.DB.DirectDatabaseQuery
$wpdb->delete( $wpdb->posts, array( 'post_type' => 'pzws_lead' ) );

delete_option( 'pzws_settings' );
delete_option( 'pzws_settings_time' );
delete_option( 'pzws_sitemap_state' );

// Rate-limit and duplicate markers.
// phpcs:ignore WordPress.DB.DirectDatabaseQuery
$wpdb->query( "DELETE FROM {$wpdb->options} WHERE option_name LIKE '\_transient\_pzws\_%' OR option_name LIKE '\_transient\_timeout\_pzws\_%'" );

// Backup of the static sitemap that activation replaced (deactivation normally restored it already).
$pzws_bak = ABSPATH . 'sitemap.xml.pzws-bak';
if ( file_exists( $pzws_bak ) ) {
	if ( @copy( $pzws_bak, ABSPATH . 'sitemap.xml' ) ) { // phpcs:ignore WordPress.PHP.NoSilencedErrors
		@unlink( $pzws_bak ); // phpcs:ignore WordPress.PHP.NoSilencedErrors, WordPress.WP.AlternativeFunctions
	}
}

wp_clear_scheduled_hook( 'pzws_daily' );
