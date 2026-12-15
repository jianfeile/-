<?php
/**
 * sitemap.xml: the three language versions of the home page, with hreflang.
 *
 * The previous site shipped a static /sitemap.xml that the web server answers
 * before WordPress. On activation it is backed up and replaced; on deactivation
 * the backup is put back.
 *
 * @package PZ_Wedding_Site
 */

defined( 'ABSPATH' ) || exit;

/**
 * The XML.
 *
 * @return string
 */
function pzws_sitemap_xml() {
	$meta  = pzws_meta();
	$mod   = isset( $meta['built'] ) ? $meta['built'] : gmdate( 'Y-m-d' );
	$sets  = array( pzws_urls( 'home' ), pzws_urls( 'privacy' ) );
	$xml   = '<?xml version="1.0" encoding="UTF-8"?>' . "\n";
	$xml  .= '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">' . "\n";
	foreach ( $sets as $urls ) {
		foreach ( $urls as $u ) {
			$xml .= "\t<url>\n\t\t<loc>" . esc_url( $u ) . "</loc>\n\t\t<lastmod>" . esc_html( $mod ) . "</lastmod>\n";
			foreach ( $urls as $l => $alt ) {
				$xml .= "\t\t" . '<xhtml:link rel="alternate" hreflang="' . esc_attr( $meta['langs'][ $l ]['html_lang'] ) . '" href="' . esc_url( $alt ) . '"/>' . "\n";
			}
			$xml .= "\t\t" . '<xhtml:link rel="alternate" hreflang="x-default" href="' . esc_url( $urls['fr'] ) . '"/>' . "\n\t</url>\n";
		}
	}
	return $xml . '</urlset>' . "\n";
}

/**
 * Serve the sitemap dynamically (used when there is no static file).
 */
function pzws_sitemap_serve() {
	status_header( 200 );
	header( 'Content-Type: application/xml; charset=UTF-8' );
	header( 'X-Robots-Tag: noindex' );
	header( 'Cache-Control: public, max-age=3600' );
	echo pzws_sitemap_xml(); // phpcs:ignore WordPress.Security.EscapeOutput
	exit;
}

/**
 * Replace the static file, keeping a backup of what was there.
 */
function pzws_sitemap_install() {
	$file  = ABSPATH . 'sitemap.xml';
	$bak   = ABSPATH . 'sitemap.xml.pzws-bak';
	$state = array(
		'had_file' => false,
		'error'    => '',
	);
	if ( ! pzws_build_ok() ) {
		return;
	}
	if ( file_exists( $file ) ) {
		$state['had_file'] = true;
		// phpcs:disable WordPress.WP.AlternativeFunctions, WordPress.PHP.NoSilencedErrors
		if ( ! is_writable( $file ) || ( ! file_exists( $bak ) && ! @copy( $file, $bak ) ) ) {
			$state['error'] = 'Le fichier sitemap.xml à la racine du site n\'a pas pu être remplacé (droits d\'écriture). Il liste encore les anciennes pages : remplacez-le à la main ou supprimez-le.';
			update_option( 'pzws_sitemap_state', $state, false );
			return;
		}
		if ( false === @file_put_contents( $file, pzws_sitemap_xml(), LOCK_EX ) ) {
			$state['error'] = 'Le fichier sitemap.xml à la racine du site n\'a pas pu être mis à jour.';
		}
		// phpcs:enable
	}
	// Without a static file, the router answers /sitemap.xml itself: nothing to write.
	update_option( 'pzws_sitemap_state', $state, false );
}

/**
 * Put the previous static file back.
 */
function pzws_sitemap_restore() {
	$file  = ABSPATH . 'sitemap.xml';
	$bak   = ABSPATH . 'sitemap.xml.pzws-bak';
	// phpcs:disable WordPress.WP.AlternativeFunctions, WordPress.PHP.NoSilencedErrors
	if ( file_exists( $bak ) ) {
		if ( @copy( $bak, $file ) ) {
			@unlink( $bak );
		}
	}
	// phpcs:enable
	delete_option( 'pzws_sitemap_state' );
}

/**
 * Keep the static file in step with the plugin build (after an update).
 */
add_action(
	'admin_init',
	function () {
		$state = get_option( 'pzws_sitemap_state' );
		$meta  = pzws_meta();
		$built = ( isset( $meta['css'] ) ? $meta['css'] : '' ) . '|' . home_url( '/' );
		if ( ! is_array( $state ) || ( isset( $state['built'] ) && $state['built'] === $built ) ) {
			return;
		}
		pzws_sitemap_install();
		$state = get_option( 'pzws_sitemap_state', array() );
		if ( is_array( $state ) ) {
			$state['built'] = $built;
			update_option( 'pzws_sitemap_state', $state, false );
		}
	}
);

// The core sitemap lists user archives and the old pages: switch it off, ours replaces it.
add_filter( 'wp_sitemaps_enabled', '__return_false' );

// ...and tell crawlers where ours is (core's own "Sitemap:" line went with its sitemap).
add_filter(
	'robots_txt',
	function ( $output, $public ) {
		return $public ? rtrim( (string) $output ) . "\n\nSitemap: " . home_url( '/sitemap.xml' ) . "\n" : $output;
	},
	10,
	2
);
