<?php
/**
 * Quote requests: public endpoint, storage, admin list, notification, retention.
 *
 * @package PZ_Wedding_Site
 */

defined( 'ABSPATH' ) || exit;

const PZWS_LEAD            = 'pzws_lead';
const PZWS_RETENTION_YEARS = 3;
const PZWS_RATE_PER_IP     = 5;   // Per hour.
const PZWS_RATE_GLOBAL     = 60;  // Per hour, all visitors together: above it, requests are kept but marked suspect.
const PZWS_RATE_SUSPECT    = 200; // Per hour: suspect requests stored before the rest is dropped.

/**
 * Services offered in the form.
 *
 * @return array key => French label (admin and e-mail are in French)
 */
function pzws_services() {
	return array(
		'croisiere' => 'Mariage en croisière',
		'photo'     => 'Photos de couple à Paris',
		'robe'      => 'Robes de mariée',
	);
}

add_action(
	'init',
	function () {
		register_post_type(
			PZWS_LEAD,
			array(
				'labels'              => array(
					'name'               => 'Demandes de devis',
					'singular_name'      => 'Demande',
					'menu_name'          => 'Demandes',
					'all_items'          => 'Toutes les demandes',
					'edit_item'          => 'Demande de devis',
					'search_items'       => 'Rechercher',
					'not_found'          => 'Aucune demande pour le moment.',
					'not_found_in_trash' => 'Aucune demande dans la corbeille.',
				),
				'public'              => false,
				'publicly_queryable'  => false,
				'exclude_from_search' => true,
				'show_ui'             => true,
				'show_in_menu'        => true,
				'show_in_nav_menus'   => false,
				'show_in_admin_bar'   => false,
				'show_in_rest'        => false,
				'has_archive'         => false,
				'rewrite'             => false,
				'query_var'           => false,
				'can_export'          => true,
				'menu_position'       => 26,
				'menu_icon'           => 'dashicons-email-alt',
				'supports'            => array( 'title' ),
				'capability_type'     => 'page',
				'map_meta_cap'        => true,
				'capabilities'        => array( 'create_posts' => 'do_not_allow' ),
			)
		);
	}
);

/* ------------------------------------------------------------------ endpoint */

add_action(
	'rest_api_init',
	function () {
		register_rest_route(
			'pzws/v1',
			'/lead',
			array(
				'methods'             => 'POST',
				'callback'            => 'pzws_lead_create',
				'permission_callback' => '__return_true', // Public form.
			)
		);
	}
);

/**
 * Visitor address used for rate limiting. Behind Cloudflare the socket address is
 * Cloudflare's, so its header is preferred. IPv6 visitors are grouped by /64, the
 * block a single connection normally owns.
 *
 * @return string
 */
function pzws_client_ip() {
	$ip = '0.0.0.0';
	foreach ( array( 'HTTP_CF_CONNECTING_IP', 'REMOTE_ADDR' ) as $k ) {
		if ( ! empty( $_SERVER[ $k ] ) ) {
			$v = trim( (string) wp_unslash( $_SERVER[ $k ] ) ); // phpcs:ignore WordPress.Security.ValidatedSanitizedInput
			if ( filter_var( $v, FILTER_VALIDATE_IP ) ) {
				$ip = $v;
				break;
			}
		}
	}
	if ( false !== strpos( $ip, ':' ) ) {
		$bin = @inet_pton( $ip ); // phpcs:ignore WordPress.PHP.NoSilencedErrors
		if ( false !== $bin && 16 === strlen( $bin ) ) {
			$ip = bin2hex( substr( $bin, 0, 8 ) ) . '::/64';
		}
	}
	return $ip;
}

/**
 * Count an event in a fixed one-hour window (the window starts with its first event
 * and is not extended by later ones). Returns the count including this event.
 *
 * @param string $key Transient key.
 * @return int
 */
function pzws_hit( $key ) {
	$now = time();
	$w   = get_transient( $key );
	if ( ! is_array( $w ) || ! isset( $w['n'], $w['t'] ) || $now - (int) $w['t'] >= HOUR_IN_SECONDS ) {
		$w = array(
			'n' => 0,
			't' => $now,
		);
	}
	++$w['n'];
	set_transient( $key, $w, max( 1, (int) $w['t'] + HOUR_IN_SECONDS - $now ) );
	return (int) $w['n'];
}

/**
 * A string field from the JSON body: scalar only, plain text, trimmed, length-limited.
 *
 * @param array  $p     Params.
 * @param string $k     Key.
 * @param int    $max   Max characters.
 * @param bool   $multi Keep line breaks.
 * @return string|null Null when too long.
 */
function pzws_field( $p, $k, $max, $multi = false ) {
	if ( ! isset( $p[ $k ] ) || ! is_scalar( $p[ $k ] ) ) {
		return '';
	}
	$v = wp_check_invalid_utf8( (string) $p[ $k ], true );
	// Control characters (a NUL byte makes mail() throw) never belong in these fields.
	$v = (string) preg_replace( $multi ? '/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/' : '/[\x00-\x1F\x7F]/', ' ', $v );
	// sanitize_text_field() would eat "%de" in "50%de remise": shield the percent sign.
	$v = str_replace( '%', "\u{E000}", $v );
	$v = $multi ? sanitize_textarea_field( $v ) : sanitize_text_field( $v );
	$v = str_replace( "\u{E000}", '%', $v );
	if ( mb_strlen( $v ) > $max ) {
		return null;
	}
	return $v;
}

/**
 * E-mail address or phone number?
 *
 * @param string $v Value.
 * @return bool
 */
function pzws_valid_contact( $v ) {
	if ( is_email( $v ) ) {
		return true;
	}
	return (bool) preg_match( '/^[+\d][\d\s().\-]{5,}$/', $v ) && strlen( preg_replace( '/\D/', '', $v ) ) >= 6;
}

/**
 * POST /pzws/v1/lead
 *
 * @param WP_REST_Request $request Request.
 * @return WP_REST_Response
 */
function pzws_lead_create( $request ) {
	$p = $request->get_json_params();
	if ( ! is_array( $p ) ) {
		$p = $request->get_body_params();
	}
	$p   = is_array( $p ) ? $p : array();
	$bad = function ( $field, $status = 400 ) {
		return new WP_REST_Response(
			array(
				'ok'    => false,
				'field' => $field,
			),
			$status
		);
	};
	$ok  = new WP_REST_Response( array( 'ok' => true ), 200 );
	$ok->header( 'Cache-Control', 'no-store' );

	// A form on another website must not be able to post here through its visitors' browsers.
	$origin = $request->get_header( 'origin' );
	if ( $origin ) {
		$oh = wp_parse_url( $origin, PHP_URL_HOST );
		$hh = wp_parse_url( home_url(), PHP_URL_HOST );
		$strip = function ( $h ) {
			return preg_replace( '/^www\./', '', strtolower( (string) $h ) );
		};
		if ( $strip( $oh ) !== $strip( $hh ) ) {
			return $bad( 'origin', 403 );
		}
	}

	$name    = pzws_field( $p, 'name', 120 );
	$contact = pzws_field( $p, 'contact', 160 );
	$service = pzws_field( $p, 'service', 20 );
	$date    = pzws_field( $p, 'date', 10 );
	$guests  = pzws_field( $p, 'guests', 4 );
	$msg     = pzws_field( $p, 'msg', 2000, true );
	$lang    = pzws_field( $p, 'lang', 2 );

	if ( null === $name || '' === $name ) {
		return $bad( 'name' );
	}
	if ( null === $contact || ! pzws_valid_contact( $contact ) ) {
		return $bad( 'contact' );
	}
	if ( ! isset( pzws_services()[ $service ] ) ) {
		return $bad( 'service' );
	}
	if ( null === $date ) {
		return $bad( 'date' );
	}
	if ( '' !== $date ) {
		$d = DateTime::createFromFormat( '!Y-m-d', $date, wp_timezone() );
		if ( ! $d || $d->format( 'Y-m-d' ) !== $date || $d->getTimestamp() < time() - 2 * DAY_IN_SECONDS || (int) $d->format( 'Y' ) > (int) gmdate( 'Y' ) + 10 ) {
			return $bad( 'date' );
		}
	}
	if ( null === $guests || ( '' !== $guests && ( ! ctype_digit( $guests ) || (int) $guests < 1 || (int) $guests > 500 ) ) ) {
		return $bad( 'guests' );
	}
	if ( null === $msg ) {
		return $bad( 'msg' );
	}
	if ( ! in_array( $lang, PZWS_LANGS, true ) ) {
		$lang = 'fr';
	}

	// Per-visitor limit. Only a keyed hash of the address is kept, for about an hour.
	$ip_key = 'pzws_r_' . substr( hash_hmac( 'sha256', pzws_client_ip(), wp_salt( 'nonce' ) ), 0, 32 );
	if ( pzws_hit( $ip_key ) > PZWS_RATE_PER_IP ) {
		$r = $bad( 'rate', 429 );
		$r->header( 'Retry-After', (string) HOUR_IN_SECONDS );
		return $r;
	}

	// Same request sent twice (double click, retry after a slow answer): keep one.
	$dup_key = 'pzws_d_' . md5( wp_json_encode( array( $name, $contact, $service, $date, $guests, $msg ) ) );
	if ( get_transient( $dup_key ) ) {
		return $ok;
	}

	/*
	 * Two signs of automation. Neither rejects the request, because a real customer
	 * must never be told "sent" while nothing was kept: the request is stored, marked
	 * as suspect, and simply not e-mailed.
	 *  - the hidden field was filled in;
	 *  - the site-wide hourly volume is far above anything normal (flood).
	 */
	$suspect = '';
	if ( ! empty( $p['pzws_hp'] ) ) {
		$suspect = 'champ caché rempli';
	} else {
		$all = pzws_hit( 'pzws_r_all' );
		if ( $all > PZWS_RATE_GLOBAL ) {
			$suspect = 'volume inhabituel';
			if ( PZWS_RATE_GLOBAL + 1 === $all ) {
				pzws_lead_alert(); // Once per hour: these requests are stored without their own e-mail.
			}
		}
	}
	if ( '' !== $suspect && pzws_hit( 'pzws_r_sus' ) > PZWS_RATE_SUSPECT ) {
		if ( 'volume inhabituel' === $suspect ) {
			// Nothing more is stored during a flood. Say so: the page then points to WhatsApp and e-mail.
			$r = $bad( 'rate', 429 );
			$r->header( 'Retry-After', (string) HOUR_IN_SECONDS );
			return $r;
		}
		return $ok; // Hidden field filled in: a robot, which gets no hint.
	}

	$summary = implode( "\n", array_filter( array( $contact, $date, $msg ) ) );
	$id      = wp_insert_post(
		wp_slash(
			array(
				'post_type'    => PZWS_LEAD,
				'post_status'  => 'private',
				'post_title'   => $name . ' — ' . pzws_services()[ $service ],
				// Plain-text copy so the admin search finds a request by e-mail, phone or message.
				'post_content' => $summary,
				'post_author'  => 0,
				'meta_input'   => array(
					'_pzws_name'    => $name,
					'_pzws_contact' => $contact,
					'_pzws_service' => $service,
					'_pzws_date'    => $date,
					'_pzws_guests'  => $guests,
					'_pzws_msg'     => $msg,
					'_pzws_lang'    => $lang,
					'_pzws_suspect' => $suspect,
				),
			)
		),
		true
	);
	if ( is_wp_error( $id ) || ! $id ) {
		return new WP_REST_Response( array( 'ok' => false ), 500 );
	}
	set_transient( $dup_key, 1, 10 * MINUTE_IN_SECONDS );

	if ( '' === $suspect ) {
		try {
			pzws_lead_notify( (int) $id );
		} catch ( \Throwable $e ) {
			// The request is stored: a mail problem must not turn that into an error for the visitor.
			error_log( 'pz-wedding-site: notification failed: ' . $e->getMessage() ); // phpcs:ignore WordPress.PHP.DevelopmentFunctions
		}
	}
	return $ok;
}

/**
 * The fields of a stored request.
 *
 * @param int $id Post ID.
 * @return array
 */
function pzws_lead_data( $id ) {
	$d = array();
	foreach ( array( 'name', 'contact', 'service', 'date', 'guests', 'msg', 'lang', 'suspect' ) as $k ) {
		$d[ $k ] = (string) get_post_meta( $id, '_pzws_' . $k, true );
	}
	$services           = pzws_services();
	$d['service_label'] = isset( $services[ $d['service'] ] ) ? $services[ $d['service'] ] : $d['service'];
	$langs              = array(
		'fr' => 'Français',
		'en' => 'Anglais',
		'zh' => 'Chinois',
	);
	$d['lang_label']    = isset( $langs[ $d['lang'] ] ) ? $langs[ $d['lang'] ] : $d['lang'];
	return $d;
}

/**
 * E-mail the team about a new request.
 *
 * @param int $id Post ID.
 */
function pzws_lead_notify( $id ) {
	$to = pzws_opt( 'notify_email' );
	if ( '' === $to || ! is_email( $to ) ) {
		return;
	}
	$d = pzws_lead_data( $id );
	foreach ( array( 'name', 'contact', 'msg' ) as $k ) {
		$d[ $k ] = wp_specialchars_decode( $d[ $k ], ENT_QUOTES ); // Plain-text mail: no HTML entities.
	}
	$lines = array(
		'Nouvelle demande reçue sur ' . wp_parse_url( home_url(), PHP_URL_HOST ),
		'',
		'Nom : ' . $d['name'],
		'Contact : ' . $d['contact'],
		'Formule : ' . $d['service_label'],
		'Date souhaitée : ' . ( '' !== $d['date'] ? $d['date'] : '—' ),
		'Invités : ' . ( '' !== $d['guests'] ? $d['guests'] : '—' ),
		'Langue de la page : ' . $d['lang_label'],
		'',
		'Message :',
		'' !== $d['msg'] ? $d['msg'] : '—',
		'',
		'Dans WordPress : ' . admin_url( 'post.php?post=' . $id . '&action=edit' ),
	);
	$headers = array( 'Content-Type: text/plain; charset=UTF-8' );
	if ( is_email( $d['contact'] ) ) {
		$headers[] = 'Reply-To: ' . sanitize_email( $d['contact'] );
	}
	$subject = '[PZ Wedding] Demande de devis — ' . $d['name'] . ' (' . $d['service_label'] . ')';
	wp_mail( $to, $subject, implode( "\n", $lines ), $headers );
}

/**
 * One message when the hourly volume becomes abnormal: from then on requests are
 * stored without an individual e-mail, so somebody has to look at the list.
 */
function pzws_lead_alert() {
	$to = pzws_opt( 'notify_email' );
	if ( '' === $to || ! is_email( $to ) ) {
		return;
	}
	try {
		wp_mail(
			$to,
			'[PZ Wedding] Volume inhabituel de demandes',
			implode(
				"\n",
				array(
					'Plus de ' . PZWS_RATE_GLOBAL . ' demandes sont arrivées en une heure sur ' . wp_parse_url( home_url(), PHP_URL_HOST ) . '.',
					'',
					'Pendant cette heure, les demandes suivantes sont enregistrées avec la mention « Suspect : volume inhabituel » et ne sont plus envoyées une par une par e-mail.',
					'Il peut s\'agir d\'envois automatiques, mais aussi de vraies demandes : merci de vérifier la liste.',
					'',
					admin_url( 'edit.php?post_type=' . PZWS_LEAD ),
				)
			),
			array( 'Content-Type: text/plain; charset=UTF-8' )
		);
	} catch ( \Throwable $e ) {
		error_log( 'pz-wedding-site: alert failed: ' . $e->getMessage() ); // phpcs:ignore WordPress.PHP.DevelopmentFunctions
	}
}

/* ------------------------------------------------------------------ admin */

add_filter(
	'manage_' . PZWS_LEAD . '_posts_columns',
	function () {
		return array(
			'cb'          => '<input type="checkbox">',
			'title'       => 'Demande',
			'pzws_contact' => 'Contact',
			'pzws_date'    => 'Date souhaitée',
			'pzws_guests'  => 'Invités',
			'pzws_lang'    => 'Langue',
			'pzws_msg'     => 'Message',
			'date'        => 'Reçue le',
		);
	}
);

add_action(
	'manage_' . PZWS_LEAD . '_posts_custom_column',
	function ( $col, $id ) {
		$d = pzws_lead_data( $id );
		switch ( $col ) {
			case 'pzws_contact':
				if ( '' !== $d['suspect'] ) {
					echo '<strong>Suspect</strong> (' . esc_html( $d['suspect'] ) . ')<br>';
				}
				if ( is_email( $d['contact'] ) ) {
					echo '<a href="' . esc_url( 'mailto:' . $d['contact'] ) . '">' . esc_html( $d['contact'] ) . '</a>';
				} else {
					echo esc_html( $d['contact'] );
				}
				break;
			case 'pzws_date':
				echo esc_html( '' !== $d['date'] ? $d['date'] : '—' );
				break;
			case 'pzws_guests':
				echo esc_html( '' !== $d['guests'] ? $d['guests'] : '—' );
				break;
			case 'pzws_lang':
				echo esc_html( $d['lang_label'] );
				break;
			case 'pzws_msg':
				echo esc_html( wp_html_excerpt( $d['msg'], 140, '…' ) );
				break;
		}
	},
	10,
	2
);

add_action(
	'add_meta_boxes_' . PZWS_LEAD,
	function () {
		add_meta_box( 'pzws_lead_box', 'Détail de la demande', 'pzws_lead_box', PZWS_LEAD, 'normal', 'high' );
	}
);

/**
 * Read-only detail of a request.
 *
 * @param WP_Post $post Post.
 */
function pzws_lead_box( $post ) {
	$d    = pzws_lead_data( $post->ID );
	$rows = array(
		'Nom'               => $d['name'],
		'Contact'           => $d['contact'],
		'Formule'           => $d['service_label'],
		'Date souhaitée'    => '' !== $d['date'] ? $d['date'] : '—',
		'Invités'           => '' !== $d['guests'] ? $d['guests'] : '—',
		'Langue de la page' => $d['lang_label'],
		'Reçue le'          => get_the_date( 'j F Y, H:i', $post ),
	);
	if ( '' !== $d['suspect'] ) {
		$rows['Contrôle anti-robot'] = 'Suspect : ' . $d['suspect'] . '. Aucun e-mail de notification n\'a été envoyé.';
	}
	echo '<table class="form-table" role="presentation">';
	foreach ( $rows as $k => $v ) {
		echo '<tr><th scope="row">' . esc_html( $k ) . '</th><td>' . esc_html( $v ) . '</td></tr>';
	}
	echo '<tr><th scope="row">Message</th><td>' . nl2br( esc_html( '' !== $d['msg'] ? $d['msg'] : '—' ) ) . '</td></tr>';
	echo '</table>';
	echo '<p class="description">Cette demande sera supprimée automatiquement ' . (int) PZWS_RETENTION_YEARS . ' ans après sa réception.</p>';
}

// A request is a record, not a document: no quick edit, no "view" link.
add_filter(
	'post_row_actions',
	function ( $actions, $post ) {
		if ( PZWS_LEAD === $post->post_type ) {
			unset( $actions['inline hide-if-no-js'], $actions['view'] );
		}
		return $actions;
	},
	10,
	2
);

// Number of requests received in the last 7 days, next to the menu entry.
add_action(
	'admin_menu',
	function () {
		global $menu;
		if ( ! is_array( $menu ) || ! current_user_can( 'edit_pages' ) ) {
			return;
		}
		$q = new WP_Query(
			array(
				'post_type'      => PZWS_LEAD,
				'post_status'    => 'private',
				'date_query'     => array( array( 'after' => '7 days ago' ) ),
				'meta_query'     => array( // phpcs:ignore WordPress.DB.SlowDBQuery
					'relation' => 'OR',
					array(
						'key'     => '_pzws_suspect',
						'compare' => 'NOT EXISTS',
					),
					// Only robots (hidden field filled in) are left out: "volume inhabituel" may be real customers.
					array(
						'key'     => '_pzws_suspect',
						'value'   => 'champ caché rempli',
						'compare' => '!=',
					),
				),
				'fields'         => 'ids',
				'posts_per_page' => 1,
				'no_found_rows'  => false,
			)
		);
		if ( ! $q->found_posts ) {
			return;
		}
		foreach ( $menu as $i => $item ) {
			if ( isset( $item[2] ) && 'edit.php?post_type=' . PZWS_LEAD === $item[2] ) {
				$menu[ $i ][0] .= ' <span class="awaiting-mod" title="7 derniers jours">' . (int) $q->found_posts . '</span>'; // phpcs:ignore WordPress.WP.GlobalVariablesOverride
			}
		}
	},
	99
);

/* ------------------------------------------------------------------ retention & privacy tools */

add_action(
	'pzws_daily',
	function () {
		$old = get_posts(
			array(
				'post_type'      => PZWS_LEAD,
				'post_status'    => 'any',
				'date_query'     => array( array( 'before' => PZWS_RETENTION_YEARS . ' years ago' ) ),
				'fields'         => 'ids',
				'posts_per_page' => 200,
			)
		);
		foreach ( $old as $id ) {
			wp_delete_post( $id, true );
		}
	}
);

// Make sure the job exists even if the plugin files were replaced without re-activation.
add_action(
	'admin_init',
	function () {
		if ( ! wp_next_scheduled( 'pzws_daily' ) ) {
			wp_schedule_event( time() + HOUR_IN_SECONDS, 'daily', 'pzws_daily' );
		}
	}
);

/**
 * Requests whose contact is a given e-mail address.
 *
 * @param string $email E-mail.
 * @return int[]
 */
function pzws_leads_by_email( $email ) {
	return get_posts(
		array(
			'post_type'      => PZWS_LEAD,
			'post_status'    => 'any',
			'fields'         => 'ids',
			'posts_per_page' => 200,
			'meta_query'     => array( // phpcs:ignore WordPress.DB.SlowDBQuery
				array(
					'key'   => '_pzws_contact',
					'value' => $email,
				),
			),
		)
	);
}

add_filter(
	'wp_privacy_personal_data_exporters',
	function ( $exporters ) {
		$exporters['pz-wedding-site'] = array(
			'exporter_friendly_name' => 'Demandes de devis PZ Wedding',
			'callback'               => function ( $email ) {
				$items = array();
				foreach ( pzws_leads_by_email( $email ) as $id ) {
					$d       = pzws_lead_data( $id );
					$items[] = array(
						'group_id'    => 'pzws_leads',
						'group_label' => 'Demandes de devis',
						'item_id'     => 'pzws-lead-' . $id,
						'data'        => array(
							array( 'name' => 'Nom', 'value' => $d['name'] ),
							array( 'name' => 'Contact', 'value' => $d['contact'] ),
							array( 'name' => 'Formule', 'value' => $d['service_label'] ),
							array( 'name' => 'Date souhaitée', 'value' => $d['date'] ),
							array( 'name' => 'Invités', 'value' => $d['guests'] ),
							array( 'name' => 'Message', 'value' => $d['msg'] ),
							array( 'name' => 'Reçue le', 'value' => get_the_date( 'Y-m-d H:i', $id ) ),
						),
					);
				}
				return array(
					'data' => $items,
					'done' => true,
				);
			},
		);
		return $exporters;
	}
);

add_filter(
	'wp_privacy_personal_data_erasers',
	function ( $erasers ) {
		$erasers['pz-wedding-site'] = array(
			'eraser_friendly_name' => 'Demandes de devis PZ Wedding',
			'callback'             => function ( $email ) {
				$n = 0;
				foreach ( pzws_leads_by_email( $email ) as $id ) {
					if ( wp_delete_post( $id, true ) ) {
						++$n;
					}
				}
				return array(
					'items_removed'  => $n > 0,
					'items_retained' => false,
					'messages'       => array(),
					'done'           => true,
				);
			},
		);
		return $erasers;
	}
);
