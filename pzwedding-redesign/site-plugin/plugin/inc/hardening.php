<?php
/**
 * Do not hand out login names to anonymous visitors.
 *
 * @package PZ_Wedding_Site
 */

defined( 'ABSPATH' ) || exit;

// REST: /wp/v2/users lists every account that has published content.
add_filter(
	'rest_pre_dispatch',
	function ( $result, $server, $request ) {
		if ( null !== $result || is_user_logged_in() ) {
			return $result;
		}
		// WordPress matches REST routes case-insensitively: so must this.
		if ( preg_match( '#^/wp/v2/users(/|$)#i', (string) $request->get_route() ) ) {
			return new WP_Error( 'rest_forbidden', 'Authentication required.', array( 'status' => 401 ) );
		}
		return $result;
	},
	10,
	3
);

// oEmbed responses carry the author's display name and archive URL.
add_filter(
	'oembed_response_data',
	function ( $data ) {
		unset( $data['author_name'], $data['author_url'] );
		return $data;
	}
);

// Author archives are redirected by the router; make sure links to them are not generated either.
add_filter(
	'author_link',
	function ( $link ) {
		return is_admin() ? $link : home_url( '/' );
	}
);

/*
 * Whatever the path or the HTTP method (the router only looks at GET requests):
 * no author archive and no feed for visitors. Both show login names.
 */
add_filter(
	'request',
	function ( $qv ) {
		if ( ! is_array( $qv ) || is_admin() || current_user_can( 'edit_pages' ) ) {
			return $qv;
		}
		unset( $qv['author'], $qv['author_name'] );
		return $qv;
	}
);
add_action(
	'template_redirect',
	function () {
		if ( ( is_feed() || is_author() ) && ! current_user_can( 'edit_pages' ) ) {
			wp_safe_redirect( home_url( '/' ), 301, 'PZ Wedding' );
			exit;
		}
	},
	0
);

// Version number in feeds and markup helps nobody.
add_filter( 'the_generator', '__return_empty_string' );

/*
 * Pages of the previous site that are neither replaced nor redirected stay reachable
 * (other plugins may depend on their URLs) but leave the search index while this
 * plugin provides the public site. To keep one of them indexed:
 * add_filter( 'pzws_noindex_leftover', fn( $noindex, $id ) => 123 === $id ? false : $noindex, 10, 2 );
 */
add_filter(
	'wp_robots',
	function ( $robots ) {
		// Not when the build is incomplete: WordPress then serves the previous site, which must stay indexed.
		if ( is_admin() || is_user_logged_in() || ! pzws_build_ok() ) {
			return $robots;
		}
		if ( ! apply_filters( 'pzws_noindex_leftover', true, get_queried_object_id() ) ) {
			return $robots;
		}
		unset( $robots['index'], $robots['max-image-preview'] );
		$robots['noindex'] = true;
		$robots['follow']  = true;
		return $robots;
	},
	99
);
