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
		if ( preg_match( '#^/wp/v2/users(/|$)#', (string) $request->get_route() ) ) {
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

// Version number in feeds and markup helps nobody.
add_filter( 'the_generator', '__return_empty_string' );
