<?php
/**
 * Settings: Réglages → PZ Wedding.
 *
 * @package PZ_Wedding_Site
 */

defined( 'ABSPATH' ) || exit;

const PZWS_OPTION = 'pzws_settings';

/**
 * Field definitions: key => [ label, help, type ].
 *
 * @return array
 */
function pzws_fields() {
	return array(
		'measure' => array(
			'title'  => 'Mesure d\'audience et publicité',
			'intro'  => 'Ces outils ne sont chargés qu\'après accord du visiteur. Tant que les deux champs sont vides, aucun bandeau cookies n\'est affiché.',
			'fields' => array(
				'ga4'   => array( 'Identifiant Google Analytics 4', 'Format G-XXXXXXXXXX.', 'text' ),
				'pixel' => array( 'Identifiant du pixel Meta', 'Uniquement des chiffres.', 'text' ),
			),
		),
		'contact' => array(
			'title'  => 'Contact',
			'intro'  => '',
			'fields' => array(
				'notify_email' => array( 'E-mail de notification', 'Le contenu complet de chaque demande de devis est envoyé à cette adresse (pensez à supprimer ces e-mails au bout de trois ans, comme l\'indique la politique de confidentialité). Laisser vide pour ne recevoir aucun e-mail : les demandes restent visibles dans le menu « Demandes ».', 'email' ),
				'instagram'    => array( 'Compte Instagram', 'Adresse complète, par exemple https://www.instagram.com/votrecompte/. Laisser vide pour ne rien afficher.', 'url' ),
			),
		),
		'legal'   => array(
			'title'  => 'Mentions légales',
			'intro'  => 'La page /mentions-legales/ et son lien en pied de page apparaissent dès que les quatre champs marqués * sont remplis.',
			'fields' => array(
				'company'   => array( 'Dénomination sociale *', 'Nom de la société tel qu\'il figure au registre.', 'text' ),
				'form'      => array( 'Forme juridique', 'Par exemple SAS, SARL, EI. Obligatoire pour une société.', 'text' ),
				'capital'   => array( 'Capital social', 'Par exemple 1 000 €. Obligatoire pour une société.', 'text' ),
				'seat'      => array( 'Siège social', 'Si différent de 8 rue Ledru-Rollin, 94200 Ivry-sur-Seine.', 'text' ),
				'siren'     => array( 'SIREN *', '9 chiffres.', 'text' ),
				'rcs'       => array( 'Ville du RCS', 'Par exemple Créteil. Obligatoire pour une société immatriculée au RCS.', 'text' ),
				'vat'       => array( 'N° de TVA intracommunautaire', 'Obligatoire si l\'entreprise est assujettie à la TVA.', 'text' ),
				'director'  => array( 'Directeur de la publication *', 'Nom et prénom.', 'text' ),
				'host'      => array( 'Hébergeur *', 'Nom, adresse et téléphone de l\'hébergeur du site.', 'text' ),
				'mediator'  => array( 'Médiateur de la consommation', 'Nom, adresse et site du médiateur auquel l\'entreprise a adhéré. Affiché tel quel.', 'text' ),
			),
		),
	);
}

/**
 * Defaults.
 *
 * @return array
 */
function pzws_defaults() {
	return array(
		'ga4'          => '',
		'pixel'        => '',
		'notify_email' => 'pz.studio.paris@gmail.com',
		'instagram'    => '',
		'company'      => '',
		'form'         => '',
		'capital'      => '',
		'seat'         => '',
		'siren'        => '',
		'rcs'          => '',
		'vat'          => '',
		'director'     => '',
		'host'         => '',
		'mediator'     => '',
	);
}

/**
 * Read one setting (or all).
 *
 * @param string|null $key Key.
 * @return mixed
 */
function pzws_opt( $key = null ) {
	static $cache = null;
	if ( null === $cache || null === $key ) {
		$saved = get_option( PZWS_OPTION, array() );
		$cache = array_merge( pzws_defaults(), is_array( $saved ) ? array_intersect_key( $saved, pzws_defaults() ) : array() );
	}
	if ( null === $key ) {
		return $cache;
	}
	return isset( $cache[ $key ] ) ? $cache[ $key ] : '';
}

/**
 * Are the legally required company details complete?
 *
 * @return bool
 */
function pzws_legal_ready() {
	foreach ( array( 'company', 'siren', 'director', 'host' ) as $k ) {
		if ( '' === pzws_opt( $k ) ) {
			return false;
		}
	}
	return true;
}

/**
 * Sanitize the whole option on save. Invalid values are rejected (previous value kept) with a notice.
 *
 * @param mixed $in Raw input.
 * @return array
 */
function pzws_sanitize_settings( $in ) {
	$old = array_merge( pzws_defaults(), (array) get_option( PZWS_OPTION, array() ) );
	$in  = is_array( $in ) ? $in : array();
	$out = $old;
	$err = function ( $key, $msg ) {
		if ( function_exists( 'add_settings_error' ) ) {
			add_settings_error( PZWS_OPTION, 'pzws_' . $key, $msg );
		}
	};

	foreach ( array_keys( pzws_defaults() ) as $k ) {
		if ( ! array_key_exists( $k, $in ) || ! is_scalar( $in[ $k ] ) ) {
			continue;
		}
		$v = trim( sanitize_text_field( wp_unslash( (string) $in[ $k ] ) ) );
		switch ( $k ) {
			case 'ga4':
				$v = strtoupper( $v );
				if ( '' !== $v && ! preg_match( '/^G-[A-Z0-9]{4,20}$/', $v ) ) {
					$err( $k, 'Identifiant Google Analytics non reconnu : il doit ressembler à G-XXXXXXXXXX. La valeur précédente est conservée.' );
					continue 2;
				}
				break;
			case 'pixel':
				if ( '' !== $v && ! preg_match( '/^\d{8,20}$/', $v ) ) {
					$err( $k, 'Identifiant du pixel Meta non reconnu : il ne contient que des chiffres. La valeur précédente est conservée.' );
					continue 2;
				}
				break;
			case 'notify_email':
				if ( '' !== $v && ! is_email( $v ) ) {
					$err( $k, 'Adresse e-mail de notification invalide. La valeur précédente est conservée.' );
					continue 2;
				}
				break;
			case 'instagram':
				if ( '' !== $v ) {
					$v     = esc_url_raw( $v, array( 'https' ) );
					$parts = wp_parse_url( $v );
					$host  = isset( $parts['host'] ) ? strtolower( $parts['host'] ) : '';
					$path  = isset( $parts['path'] ) ? $parts['path'] : '';
					if ( ! in_array( $host, array( 'instagram.com', 'www.instagram.com' ), true ) || ! preg_match( '#^/[A-Za-z0-9._]{1,30}/?$#', $path ) ) {
						$err( $k, 'Adresse Instagram non reconnue : indiquez https://www.instagram.com/votrecompte/. La valeur précédente est conservée.' );
						continue 2;
					}
					$v = 'https://www.instagram.com/' . trim( $path, '/' ) . '/';
				}
				break;
			case 'siren':
				$v = preg_replace( '/\s+/', '', $v );
				if ( '' !== $v && ! preg_match( '/^\d{9}$/', $v ) ) {
					$err( $k, 'Le SIREN doit contenir 9 chiffres. La valeur précédente est conservée.' );
					continue 2;
				}
				break;
			default:
				$v = mb_substr( $v, 0, 300 );
		}
		$out[ $k ] = $v;
	}
	return array_intersect_key( $out, pzws_defaults() );
}

add_action(
	'admin_init',
	function () {
		register_setting(
			'pzws',
			PZWS_OPTION,
			array(
				'type'              => 'array',
				'sanitize_callback' => 'pzws_sanitize_settings',
				'default'           => array(),
				'show_in_rest'      => false,
			)
		);
	}
);

add_action(
	'admin_menu',
	function () {
		add_options_page( 'PZ Wedding', 'PZ Wedding', 'manage_options', 'pzws', 'pzws_settings_page' );
	}
);

add_filter(
	'plugin_action_links_' . plugin_basename( PZWS_FILE ),
	function ( $links ) {
		array_unshift( $links, '<a href="' . esc_url( admin_url( 'options-general.php?page=pzws' ) ) . '">Réglages</a>' );
		return $links;
	}
);

/**
 * Render the settings screen.
 */
function pzws_settings_page() {
	if ( ! current_user_can( 'manage_options' ) ) {
		return;
	}
	$o = pzws_opt( null );
	?>
	<div class="wrap">
		<h1>PZ Wedding</h1>
		<p>Les pages publiques (accueil en trois langues, confidentialité, mentions légales) sont fournies par cette extension.</p>
		<p><strong>Désactiver</strong> l'extension rétablit le site précédent. Les demandes et ces réglages sont conservés, mais les demandes ne sont plus visibles ni supprimées au bout de trois ans tant que l'extension est désactivée : réactivez-la, ou supprimez-la si le retour en arrière est définitif.<br>
		<strong>Supprimer</strong> l'extension efface définitivement toutes les demandes et ces réglages (exportez-les d'abord : Outils → Exporter → Demandes de devis). Pour une mise à jour, téléversez le nouveau fichier zip et choisissez « Remplacer la version actuelle », sans supprimer l'extension.</p>
		<?php
		$sm = get_option( 'pzws_sitemap_state', array() );
		if ( ! empty( $sm['error'] ) ) {
			echo '<div class="notice notice-warning inline"><p>' . esc_html( $sm['error'] ) . '</p></div>';
		}
		// A static robots.txt is answered by the web server: WordPress cannot add the Sitemap line to it.
		$robots = ABSPATH . 'robots.txt';
		if ( is_readable( $robots ) && false === stripos( (string) file_get_contents( $robots ), '/sitemap.xml' ) ) { // phpcs:ignore WordPress.WP.AlternativeFunctions
			echo '<div class="notice notice-warning inline"><p>Un fichier robots.txt statique existe à la racine du site : ajoutez-y la ligne « Sitemap: ' . esc_html( home_url( '/sitemap.xml' ) ) . ' ».</p></div>';
		}
		?>
		<p>Tant que l'extension est active, les autres pages WordPress (ancien site) restent accessibles mais sont servies en « noindex » aux visiteurs. Pour en garder une dans Google : filtre <code>pzws_noindex_leftover</code>.</p>
		<form method="post" action="options.php">
			<?php settings_fields( 'pzws' ); ?>
			<?php foreach ( pzws_fields() as $group ) : ?>
				<h2><?php echo esc_html( $group['title'] ); ?></h2>
				<?php if ( $group['intro'] ) : ?>
					<p><?php echo esc_html( $group['intro'] ); ?></p>
				<?php endif; ?>
				<table class="form-table" role="presentation">
					<?php foreach ( $group['fields'] as $key => $f ) : ?>
						<tr>
							<th scope="row"><label for="pzws_<?php echo esc_attr( $key ); ?>"><?php echo esc_html( $f[0] ); ?></label></th>
							<td>
								<input class="regular-text" type="<?php echo esc_attr( $f[2] ); ?>" id="pzws_<?php echo esc_attr( $key ); ?>" name="<?php echo esc_attr( PZWS_OPTION . '[' . $key . ']' ); ?>" value="<?php echo esc_attr( $o[ $key ] ); ?>" autocomplete="off">
								<?php if ( $f[1] ) : ?>
									<p class="description"><?php echo esc_html( $f[1] ); ?></p>
								<?php endif; ?>
							</td>
						</tr>
					<?php endforeach; ?>
				</table>
			<?php endforeach; ?>
			<?php submit_button(); ?>
		</form>
	</div>
	<?php
}

/**
 * A French site must publish who is behind it: remind the administrators until it does.
 */
add_action(
	'admin_notices',
	function () {
		if ( ! current_user_can( 'manage_options' ) || pzws_legal_ready() ) {
			return;
		}
		echo '<div class="notice notice-warning"><p><strong>PZ Wedding :</strong> les mentions légales ne sont pas encore publiées. Renseignez la dénomination sociale, le SIREN, le directeur de la publication et l\'hébergeur dans <a href="' . esc_url( admin_url( 'options-general.php?page=pzws' ) ) . '">Réglages → PZ Wedding</a> (obligation légale pour un site professionnel).</p></div>';
	}
);
