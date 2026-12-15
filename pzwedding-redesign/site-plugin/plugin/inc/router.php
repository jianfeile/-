<?php
/**
 * Routing: which requests the plugin answers itself, and where old addresses go.
 *
 * Everything is decided from the request path, before WordPress runs its main
 * query, so the theme and the other plugins' front-end code never load for
 * these pages.
 *
 * @package PZ_Wedding_Site
 */

defined( 'ABSPATH' ) || exit;

/**
 * Old addresses of the previous site => anchor on the new page.
 *
 * @return array regex => target path (relative to home)
 */
function pzws_legacy_map() {
	return array(
		'#^(accueil|mariage-en-croisiere|hello-world)$#'                 => '/',
		'#^(programme-forfait|a-propos-programme-forfait(-m)?)$#'        => '/#offres',
		'#^(galeries?(-m|-mobile)?(/(images|videos))?|images|videos)$#'  => '/#lieux',
		'#^robes?-de-mariee(-m|-mobile)?$#'                              => '/#robes',
		'#^contact(-m|-mobile)?$#'                                       => '/#contact',
		'#^(author/.+|(.+/)?feed(/[a-z0-9-]+)?|category/.+|tag/.+|\d{4}(/\d{2}){0,2}(/.+)?)$#' => '/',
	);
}

/**
 * Query-string keys that mean "this request is for WordPress, not for us".
 *
 * @return array
 */
function pzws_wp_query_keys() {
	// WordPress redirects or answers these itself, for everyone.
	$keys = array( 'p', 'page_id', 'attachment_id', 'robots', 'sitemap' );
	// Previews and the editors' tools only mean something to a signed-in user.
	if ( is_user_logged_in() ) {
		$keys = array_merge( $keys, array( 'preview', 'preview_id', 'preview_nonce', 'elementor-preview', 'elementor_library', 'customize_changeset_uuid', 'wp_customize' ) );
	}
	if ( defined( 'ALTERNATE_WP_CRON' ) && ALTERNATE_WP_CRON ) {
		$keys[] = 'doing_wp_cron';
	}
	if ( class_exists( 'WooCommerce' ) ) {
		$keys[] = 'wc-ajax';
	}
	return $keys;
}

/**
 * Query-string keys that would make WordPress show the previous site (search results,
 * feeds, archives) instead of our pages. Visitors are sent to the home page; editors
 * keep access to them.
 *
 * @return array
 */
function pzws_old_query_keys() {
	return array( 's', 'feed', 'cat', 'tag', 'm', 'post_type', 'name', 'pagename', 'tb', 'embed', 'author', 'author_name' );
}

/**
 * Request path relative to the site home, without leading/trailing slashes info lost:
 * returns array( path without leading slash, has trailing slash ).
 *
 * @return array|null
 */
function pzws_request_path() {
	if ( empty( $_SERVER['REQUEST_URI'] ) ) {
		return null;
	}
	$uri  = wp_unslash( $_SERVER['REQUEST_URI'] ); // phpcs:ignore WordPress.Security.ValidatedSanitizedInput -- only compared against fixed patterns.
	$path = wp_parse_url( 'http://x' . ( '/' === substr( $uri, 0, 1 ) ? '' : '/' ) . $uri, PHP_URL_PATH );
	if ( ! is_string( $path ) ) {
		return null;
	}
	$path = rawurldecode( $path );
	$base = (string) wp_parse_url( home_url( '/' ), PHP_URL_PATH );
	if ( '' !== $base && '/' !== $base ) {
		if ( 0 !== strpos( $path, $base ) ) {
			return null;
		}
		$path = '/' . substr( $path, strlen( $base ) );
	}
	// "//" must not be a way around the router: WordPress treats it as "/".
	$path = preg_replace( '#/{2,}#', '/', $path );
	// The previous site also answered under /index.php/slug.
	$path = preg_replace( '#^/index\.php(/|$)#', '/', $path );
	return array( trim( $path, '/' ), '/' === substr( $path, -1 ) );
}

/**
 * 301/302 to a path of this site, keeping campaign parameters.
 *
 * @param string $target Path, may contain a #fragment.
 * @param int    $status Status.
 */
function pzws_redirect( $target, $status = 301 ) {
	$frag = '';
	$pos  = strpos( $target, '#' );
	if ( false !== $pos ) {
		$frag   = substr( $target, $pos );
		$target = substr( $target, 0, $pos );
	}
	$keep = array();
	foreach ( $_GET as $k => $v ) { // phpcs:ignore WordPress.Security.NonceVerification
		if ( is_string( $v ) && preg_match( '/^(utm_[a-z_]+|gclid|gbraid|wbraid|fbclid|msclkid)$/', (string) $k ) ) {
			$keep[ $k ] = sanitize_text_field( wp_unslash( $v ) );
		}
	}
	$url = home_url( $target );
	if ( $keep ) {
		$url = add_query_arg( array_map( 'rawurlencode', $keep ), $url );
	}
	// Short cache so that deactivating the plugin really undoes the redirect.
	header( 'Cache-Control: public, max-age=3600' );
	wp_safe_redirect( $url . $frag, $status, 'PZ Wedding' );
	exit;
}

/**
 * Main router.
 */
function pzws_route() {
	if ( is_admin() || wp_doing_ajax() || wp_doing_cron() || ( defined( 'WP_CLI' ) && WP_CLI ) || ( defined( 'XMLRPC_REQUEST' ) && XMLRPC_REQUEST ) || ( defined( 'WP_INSTALLING' ) && WP_INSTALLING ) ) {
		return;
	}
	$method = isset( $_SERVER['REQUEST_METHOD'] ) ? strtoupper( (string) $_SERVER['REQUEST_METHOD'] ) : 'GET'; // phpcs:ignore WordPress.Security.ValidatedSanitizedInput
	if ( 'GET' !== $method && 'HEAD' !== $method ) {
		return;
	}
	if ( ! pzws_build_ok() ) {
		return;
	}
	$req = pzws_request_path();
	if ( null === $req ) {
		return;
	}
	list( $path, $slash ) = $req;

	// Anything addressed to WordPress itself stays with WordPress.
	if ( preg_match( '#^(wp-admin|wp-json|wp-content|wp-includes|wp-login\.php|wp-cron\.php|xmlrpc\.php|wp-[a-z-]+\.php)(/|$)#', $path ) ) {
		return;
	}
	// phpcs:disable WordPress.Security.NonceVerification
	$editor = current_user_can( 'edit_pages' );
	// Same test as WordPress: an empty rest_route is not a REST request.
	if ( ! empty( $_GET['rest_route'] ) && is_string( $_GET['rest_route'] ) ) {
		return;
	}
	// User-name enumeration (/?author=1), old search/feed/archive views: not for visitors.
	if ( ! $editor ) {
		$ours = in_array( strtolower( $path ), array( '', 'en', 'zh', 'fr', 'confidentialite', 'en/privacy', 'zh/privacy', 'mentions-legales' ), true );
		foreach ( pzws_old_query_keys() as $k ) {
			// On our own addresses every such key is redirected; elsewhere only the ones
			// that reveal login names, so other plugins' URLs are left alone.
			if ( isset( $_GET[ $k ] ) && ( $ours || in_array( $k, array( 'author', 'author_name', 'feed' ), true ) ) ) {
				// Our own page again, without the stray parameter (and in the same language).
				pzws_redirect( $ours && '' !== $path ? '/' . strtolower( $path ) . '/' : '/' );
			}
		}
	}
	foreach ( array_merge( pzws_wp_query_keys(), pzws_old_query_keys() ) as $k ) {
		if ( isset( $_GET[ $k ] ) ) {
			return;
		}
	}
	// Editors can still look at a page of the previous site: /accueil/?pzws_old=1.
	if ( $editor && isset( $_GET['pzws_old'] ) ) {
		return;
	}

	// Old language switch: /?lang=en.
	if ( '' === $path && isset( $_GET['lang'] ) && is_string( $_GET['lang'] ) ) {
		$l = strtolower( substr( sanitize_key( wp_unslash( $_GET['lang'] ) ), 0, 2 ) );
		if ( 'en' === $l || 'zh' === $l ) {
			pzws_redirect( '/' . $l . '/' );
		}
		pzws_redirect( '/' );
	}
	// phpcs:enable

	$pages = array(
		''                 => array( 'home', 'fr' ),
		'en'               => array( 'home', 'en' ),
		'zh'               => array( 'home', 'zh' ),
		'confidentialite'  => array( 'privacy', 'fr' ),
		'en/privacy'       => array( 'privacy', 'en' ),
		'zh/privacy'       => array( 'privacy', 'zh' ),
		'mentions-legales' => array( 'legal', 'fr' ),
	);
	$lower = strtolower( $path );
	if ( isset( $pages[ $lower ] ) ) {
		list( $kind, $lang ) = $pages[ $lower ];
		if ( 'legal' === $kind && ! pzws_legal_ready() ) {
			return; // Not published yet: regular 404.
		}
		if ( $lower !== $path || ( '' !== $path && ! $slash ) ) {
			pzws_redirect( '/' . $lower . '/' );
		}
		if ( 'home' === $kind ) {
			pzws_render_home( $lang );
		} elseif ( 'privacy' === $kind ) {
			pzws_render_privacy( $lang );
		} else {
			pzws_render_legal();
		}
	}

	if ( 'fr' === $lower ) {
		pzws_redirect( '/' );
	}
	if ( 'wp-sitemap.xml' === $lower || preg_match( '#^wp-sitemap-[a-z0-9-]+\.xml$#', $lower ) ) {
		pzws_redirect( '/sitemap.xml' );
	}
	if ( 'sitemap.xml' === $lower ) {
		// Only reached when no static sitemap.xml exists at the web root.
		pzws_sitemap_serve();
	}

	// The previous site switched language with ?lang=en|zh on every page.
	$prefix = '';
	if ( isset( $_GET['lang'] ) && is_string( $_GET['lang'] ) ) { // phpcs:ignore WordPress.Security.NonceVerification
		$l = strtolower( substr( sanitize_key( wp_unslash( $_GET['lang'] ) ), 0, 2 ) ); // phpcs:ignore WordPress.Security.NonceVerification
		if ( 'en' === $l || 'zh' === $l ) {
			$prefix = '/' . $l;
		}
	}
	if ( 'privacy' === $lower || 'fr/privacy' === $lower || 'fr/confidentialite' === $lower || 'politique-de-confidentialite' === $lower ) {
		pzws_redirect( '' !== $prefix ? $prefix . '/privacy/' : '/confidentialite/' );
	}
	foreach ( pzws_legacy_map() as $re => $target ) {
		if ( preg_match( $re, $lower ) ) {
			pzws_redirect( $prefix . $target );
		}
	}
}
add_action( 'wp_loaded', 'pzws_route', 1 );

/**
 * Branded 404 for everything WordPress could not resolve.
 */
function pzws_maybe_404() {
	if ( ! is_404() || is_admin() || is_feed() || is_robots() || ! pzws_build_ok() ) {
		return;
	}
	$req  = pzws_request_path();
	$path = $req ? strtolower( $req[0] ) : '';
	if ( preg_match( '#\.(xml|txt|json|js|css|map|png|jpe?g|gif|webp|svg|ico|woff2?|php)$#', $path ) ) {
		return;
	}
	$lang = 'fr';
	if ( 0 === strpos( $path, 'en/' ) ) {
		$lang = 'en';
	} elseif ( 0 === strpos( $path, 'zh/' ) ) {
		$lang = 'zh';
	}
	pzws_render_404( $lang );
}
// After core's own fixes for a 404 (old slugs, /login, /admin: priorities 10 and 1000).
add_action( 'template_redirect', 'pzws_maybe_404', 1001 );

/**
 * WordPress must not "correct" /en/ or /zh/ by guessing a similar slug.
 */
add_filter(
	'do_redirect_guess_404_permalink',
	'__return_false'
);
