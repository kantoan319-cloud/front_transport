/*
 * =============================================================================
 *  VUE 3D DE L'ÉTUDE DE LIGNE (iZOTRA) — fichier unique, à copier tel quel
 * =============================================================================
 *
 * À QUOI SERT CETTE VUE
 * ---------------------
 * Elle montre en plein écran, en 3D, le trajet d'un scénario de ligne de bus :
 *   - le tracé (l'aller, puis le retour en tirets plus foncés s'il est
 *     différent), les arrêts numérotés, le relief et les bâtiments ;
 *   - de jour ou de nuit (lampadaires, fenêtres éclairées, ciel étoilé) ;
 *   - un « survol » du trajet dans le sens de la marche, avec un bus en 3D ;
 *   - une barre en bas pour avancer ou reculer (glisser, flèches du clavier,
 *     arrêt précédent ou suivant) et un bouton « Vue d'ensemble » ;
 *   - à chaque arrêt atteint, les lieux des cibles (écoles, santé, marchés,
 *     emplois) qu'il dessert dans le rayon de desserte apparaissent.
 * La fenêtre est accessible : le focus reste dedans, Échap la ferme, et les
 *  lecteurs d'écran entendent les arrêts atteints.
 *
 * Tout le code utile est dans ce fichier : calculs du trajet et de la caméra,
 * bus et voile de nuit en WebGL, ambiance jour/nuit, textes en français et en
 * malgache. Aucun import vers d'autres fichiers du projet. Aucun secret : pas
 * de clé, pas de jeton, pas de contenu de fichier .env.
 *
 * Origine (dépôt izotra, branche develop) : components/etudeLigne/
 * Vue3DScenario.jsx, carte3d.js, ambianceCarte3d.js, busCarte3d.js,
 * HabillageBord.jsx, iconesCarte.js, iconesCibles.js ; utils/trace3d.js,
 * vueBord.js, ambiance3d.js, bus3d.js, decisionLigne.js (extraits) ;
 * services/Carte3D.service.js ; locales/fr et locales/mg (textes).
 *
 * BIBLIOTHÈQUES À INSTALLER (versions du package.json d'iZOTRA)
 * -------------------------------------------------------------
 *   npm install react@^19.1.0 react-dom@^19.1.0 maplibre-gl@^6.17.0 @turf/turf@^7.2.0 lucide-react@^0.525.0
 *   npm install -D vite@^7.0.3 @vitejs/plugin-react@^4.6.0 tailwindcss@^3.4.17 postcss@^8.5.6 autoprefixer@^10.4.21
 *
 *   - Vite : le fichier utilise deux choses propres à Vite :
 *       import('maplibre-gl/dist/maplibre-gl-worker.mjs?url')  (adresse du
 *       « worker » de MapLibre, voir chargerMapLibre) et import.meta.env
 *       (adresse de l'API, voir URL_API_PAR_DEFAUT). Avec un autre outil
 *       d'assemblage, il suffit de changer ces deux endroits.
 *   - Tailwind CSS 3 : toute la mise en page est en classes Tailwind, y compris
 *     dans du HTML construit en JavaScript. Ajoutez le chemin de ce fichier
 *     dans « content » de tailwind.config.js, par exemple
 *     content: ['./index.html', './src/**\/*.{js,jsx}'].
 *     Aucune couleur personnalisée n'est nécessaire : le vert d'iZOTRA est
 *     écrit directement (#098e00, et #067000 au survol des boutons).
 *     La classe « theme-fixed » sert au thème sombre d'iZOTRA ; sans ce thème,
 *     elle ne fait rien et peut rester.
 *   - La feuille de style de MapLibre (maplibre-gl.css) est chargée par ce
 *     fichier, à l'ouverture de la vue.
 *
 * UTILISATION
 * -----------
 *   import Vue3DScenario, { configurationPublique } from './vue3d-etude-ligne';
 *
 *   {ouverte && (
 *     <Vue3DScenario
 *       titre="Ligne 5 — scénario A"
 *       resume="9,8 km · 14 arrêts"
 *       positions={aller}
 *       positionsRetour={retour}
 *       arrets={arrets}
 *       lieux={lieux}
 *       rayonM={400}
 *       couleur="#098e00"
 *       configuration={configurationPublique(aller)}
 *       langue="fr"
 *       onFermer={() => setOuverte(false)}
 *     />
 *   )}
 *
 * La vue s'affiche par-dessus toute la page (portail React dans <body>,
 * z-index 1100) : on la monte pour l'ouvrir, on la démonte pour la fermer.
 *
 * DONNÉES ATTENDUES (propriétés du composant)
 * -------------------------------------------
 * Attention à l'ordre des coordonnées : comme dans Leaflet, positions,
 * positionsRetour et arrets[].position sont en [latitude, longitude] ; les
 * lieux (lieux[].point) et la configuration de la carte sont en
 * [longitude, latitude], comme dans GeoJSON.
 *
 *   titre            texte    Titre affiché en haut (nom du scénario).
 *   resume           texte    Facultatif. Ligne sous le titre.
 *   positions        tableau  Tracé de l'ALLER : [[lat, lng], [lat, lng], ...].
 *                             Un tracé GeoJSON (LineString en [lng, lat]) se
 *                             convertit avec positionsDepuisTrace(trace).
 *   positionsRetour  tableau  Facultatif. Tracé du RETOUR quand il diffère de
 *                             l'aller (parcouru après l'aller, dessiné en
 *                             tirets plus foncés). [] sinon.
 *   arrets           tableau  Arrêts dans l'ordre du trajet : ceux de l'aller,
 *                             puis ceux du retour (sans répéter le terminus ni
 *                             le départ). Chaque arrêt :
 *                               { ordre: 1,              // numéro affiché
 *                                 nom: 'Gare routière',  // vide : « Arrêt sans nom »
 *                                 position: [lat, lng],
 *                                 retour: false }        // true : arrêt du retour
 *   lieux            tableau  Lieux des cibles de l'étude, ou null tant qu'ils
 *                    ou null  ne sont pas chargés (ils peuvent arriver après
 *                             l'ouverture : la carte les ajoute sans se
 *                             recharger). Chaque lieu :
 *                               { nom: 'Lycée ...',
 *                                 codeCible: 'ETUDIANTS', // ou SANTE, MARCHE,
 *                                                         // EMPLOYES (autre : icône générique)
 *                                 point: [lng, lat] }
 *                             Seuls les lieux à moins de rayonM d'un arrêt sont
 *                             montrés.
 *   rayonM           nombre   Rayon de desserte en mètres (400 par défaut).
 *   couleur          texte    Couleur du tracé et des arrêts, '#rgb' ou
 *                             '#rrggbb' (sinon le vert #098e00).
 *   onFermer         fonction Appelée par le bouton « Fermer » et la touche Échap.
 *   langue           texte    'fr' (par défaut) ou 'mg' : textes et format
 *                             des nombres.
 *   textes           objet    Facultatif. Remplace une partie des textes, avec
 *                             les mêmes clés que TEXTES_VUE3D.fr (par exemple
 *                             { etudesLigne: { vue3d: { titre: 'Vue 3D' } } }).
 *
 * D'où vient la carte (fond de carte et relief) — une seule des trois façons :
 *   configuration    objet    La configuration elle-même (voir le format
 *                             ci-dessous). Sans serveur : configurationPublique(positions).
 *   chargerConfiguration      Fonction (signal) => Promise<configuration>, si
 *                    fonction l'application a sa propre façon de la récupérer
 *                             (par exemple avec ses en-têtes d'authentification).
 *   municipalityId   texte    Code de la commune : la configuration est alors
 *    (+ urlApi)               demandée à l'API serviceflotte d'iZOTRA :
 *                             GET {urlApi}/serviceflotte/municipalities/{id}/map-3d
 *                             (réponse { data: configuration }). urlApi vaut par
 *                             défaut import.meta.env.VITE_SERVICEFLOTTE_URL
 *                             (sinon VITE_API_BASE_URL_DEFAULT), à définir dans
 *                             le .env du projet qui utilise ce fichier.
 *
 * Format de la configuration (coordonnées en [longitude, latitude]) :
 *   {
 *     styleUrl: 'https://tiles.openfreemap.org/styles/bright', // style MapLibre
 *     terrain: {                                               // source de relief
 *       type: 'raster-dem',
 *       tiles: ['https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'],
 *       encoding: 'terrarium', tileSize: 256, maxzoom: 15,
 *       attribution: '...',
 *     },
 *     center: [lng, lat],               // centre de la commune
 *     bounds: [[ouest, sud], [est, nord]], // cadre utilisé s'il n'y a ni tracé ni arrêt
 *   }
 * Le style doit suivre le schéma OpenMapTiles (couche « transportation »,
 * bâtiments en fill-extrusion) pour la chaussée, les lampadaires et les ombres.
 */
import { createElement, useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  AlertTriangle,
  Briefcase,
  GraduationCap,
  HeartPulse,
  Loader2,
  Maximize,
  Moon,
  Pause,
  Play,
  RotateCcw,
  ShoppingBasket,
  SkipBack,
  SkipForward,
  Sun,
  Target,
  X,
} from 'lucide-react';
import { bearing, distance } from '@turf/turf';
import './vue3d.css';
// maplibre-gl et sa feuille de style ne sont pas importés ici : ils sont
// téléchargés à l'ouverture de la vue (voir chargerMapLibre).

// =============================================================================
// Outils communs
// (d'après utils/trace3d.js, vueBord.js, ambiance3d.js, bus3d.js)
// =============================================================================

const borner = (valeur, min, max) => Math.min(Math.max(valeur, min), max);
const radians = degres => (degres * Math.PI) / 180;


// =============================================================================
// Coordonnées et formats de nombres
// (d'après utils/decisionLigne.js, extraits)
// =============================================================================

const versLngLat = ([lat, lng]) => [Number(lng), Number(lat)];
const versLatLng = ([lng, lat]) => [Number(lat), Number(lng)];

// Tracé GeoJSON (LineString en [longitude, latitude]) → positions en
// [latitude, longitude], le format de la propriété positions.
export function positionsDepuisTrace(trace) {
  const coordonnees = trace?.coordinates;
  return Array.isArray(coordonnees) ? coordonnees.map(versLatLng) : [];
}

// Distance en mètres entre deux positions [latitude, longitude] (haversine).
function distanceM([lat1, lng1], [lat2, lng2]) {
  const rad = degres => (degres * Math.PI) / 180;
  const h =
    Math.sin(rad(lat2 - lat1) / 2) ** 2 +
    Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(rad(lng2 - lng1) / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.sqrt(h));
}

const localeNombres = langue => (langue === 'mg' ? 'mg-MG' : 'fr-FR');

function formaterNombre(valeur, decimales = 0, langue = 'fr', minimum = 0) {
  const nombre = Number(valeur);
  if (valeur === null || valeur === undefined || valeur === '' || !Number.isFinite(nombre)) {
    return '—';
  }
  return new Intl.NumberFormat(localeNombres(langue), {
    maximumFractionDigits: decimales,
    minimumFractionDigits: minimum,
  }).format(nombre);
}

// =============================================================================
// Cibles : pictogramme et couleur
// (d'après components/etudeLigne/iconesCibles.js)
// =============================================================================

// Pictogramme et couleur de chaque cible, communs au sélecteur de cibles, à la
// carte et à sa légende ; une cible inconnue prend l'icône générique.
// Étudiants en violet (charte, tailwind.config.js : violet) et Santé en rose :
// le bleu se confondait avec les arrêts disponibles, le rouge avec la route
// mauvaise et les risques. Marché (orange) et Employés (bleuFonce) : charte.
const CIBLES_VISUEL = {
  ETUDIANTS: { Icone: GraduationCap, couleur: '#6b4fd2' },
  SANTE: { Icone: HeartPulse, couleur: '#db2777' },
  MARCHE: { Icone: ShoppingBasket, couleur: '#e98c21' },
  EMPLOYES: { Icone: Briefcase, couleur: '#003078' },
};

const visuelCible = code => CIBLES_VISUEL[code] || { Icone: Target, couleur: '#067000' };

// Gris des lieux déjà desservis : les lieux restant à desservir gardent la
// couleur de leur cible et ressortent sur la carte.
const COULEUR_DESSERVI = '#9ca3af';

// =============================================================================
// Pastilles des arrêts et des lieux (HTML)
// (d'après components/etudeLigne/iconesCarte.js, extraits)
// =============================================================================

const COULEUR_VALIDE = /^#(?:[0-9A-Fa-f]{3}|[0-9A-Fa-f]{6})$/;

const couleurSure = (couleur, defaut = '#098e00') =>
  COULEUR_VALIDE.test(String(couleur || '')) ? couleur : defaut;

// Couleur du retour (quand il diffère de l'aller) : la couleur de l'étude
// assombrie de 40 %, nette et non pâle (vert choisi → vert foncé).
function couleurRetour(couleur) {
  let hex = couleurSure(couleur).slice(1);
  if (hex.length === 3) hex = [...hex].map(c => c + c).join('');
  const assombrir = debut => Math.round(parseInt(hex.slice(debut, debut + 2), 16) * 0.6);
  return `#${[0, 2, 4].map(debut => assombrir(debut).toString(16).padStart(2, '0')).join('')}`;
}

// HTML de la pastille, partagé entre la carte 2D (Leaflet) et la vue 3D
// (MapLibre) pour que les arrêts aient le même aspect sur les deux. Arrêt du
// retour (quand il diffère de l'aller) : pastille blanche cerclée de la
// couleur du retour (plus foncée).
const htmlArretNumerote = (numero, couleur, retour = false) =>
  retour
    ? `<div style="border-color:${couleurRetour(couleur)};color:${couleurRetour(couleur)}" class="flex h-7 w-7 items-center justify-center rounded-full border-[3px] bg-white text-xs font-bold shadow-md">${Number(numero) || ''}</div>`
    : `<div style="background:${couleurSure(couleur)}" class="flex h-7 w-7 items-center justify-center rounded-full border-2 border-white text-xs font-bold text-white shadow-md">${Number(numero) || ''}</div>`;

// Pictogramme blanc d'une cible, en SVG (aucune donnée saisie dedans).
const svgCible = (codeCible, taille) =>
  renderToStaticMarkup(
    createElement(visuelCible(codeCible).Icone, { size: taille, color: '#ffffff', strokeWidth: 2.25 })
  );

// HTML de la pastille d'un lieu, partagé entre la carte 2D (Leaflet) et la vue
// 3D (MapLibre) : pictogramme de la cible sur sa couleur, ou sur du gris.
const htmlLieuCible = (codeCible, { gris = false, taille = 30, icone = 16 } = {}) =>
  `<div style="background:${gris ? COULEUR_DESSERVI : visuelCible(codeCible).couleur};width:${taille}px;height:${taille}px;opacity:${gris ? 0.8 : 1}" class="flex items-center justify-center rounded-lg border-2 border-white shadow-md">${svgCible(codeCible, icone)}</div>`;

// Petite puce d'une cible (pictogramme sur sa couleur), à placer dans un texte.
const htmlPuceCible = (codeCible, taille = 18) =>
  `<span style="background:${visuelCible(codeCible).couleur};width:${taille}px;height:${taille}px" class="inline-flex shrink-0 items-center justify-center rounded">${svgCible(codeCible, Math.round(taille * 0.62))}</span>`;

// =============================================================================
// Géométrie du trajet : parcours, cadrage, morceaux, tirets, arrêts
// (d'après utils/trace3d.js)
// =============================================================================

// Géométrie de la vue 3D d'un scénario. MapLibre attend [longitude, latitude],
// à l'inverse de Leaflet : la conversion se fait ici, une seule fois, et tout
// le reste de la vue 3D travaille en [longitude, latitude].

// Positions Leaflet [latitude, longitude] → coordonnées [longitude, latitude].
// Les points incomplets ou hors du globe sont écartés.
const versCoordonnees3D = (positions = []) =>
  positions
    .filter(position => Array.isArray(position) && position.length >= 2)
    .map(versLngLat)
    .filter(
      ([lng, lat]) =>
        Number.isFinite(lng) &&
        Number.isFinite(lat) &&
        Math.abs(lat) <= 90 &&
        Math.abs(lng) <= 180
    );

// Parcours de la vue 3D, en [longitude, latitude] : l'aller puis, s'il
// diffère, le retour (le point du terminus n'est pas répété).
// indiceFinAller : indice du dernier point de l'aller dans le parcours, pour
// peindre le retour dans sa couleur ; null sans retour différent.
function enchainerAllerRetour(aller = [], retour = []) {
  if (aller.length < 2 || retour.length < 2) return { coordonnees: aller, indiceFinAller: null };
  const fin = aller[aller.length - 1];
  const raccord = fin[0] === retour[0][0] && fin[1] === retour[0][1];
  return {
    coordonnees: [...aller, ...(raccord ? retour.slice(1) : retour)],
    indiceFinAller: aller.length - 1,
  };
}

// --- Cadrage d'une vue inclinée ----------------------------------------------
// Une carte inclinée grossit ce qui est près de la caméra et écrase ce qui est
// loin : le cadrage « à plat » de MapLibre (fitBounds) laisse alors le trajet
// trop petit ou coupé sur les côtés. On calcule donc ici où un point tombe à
// l'écran, nord en haut, puis le plus grand zoom qui garde tout visible.

const TAILLE_TUILE = 512;
const POINTS_MAX_CADRAGE = 400;

// Projection de la carte (Web Mercator) : x vers l'est, y vers le sud, de 0 à 1.
const versMercator = ([lng, lat]) => [
  (lng + 180) / 360,
  0.5 - Math.log(Math.tan(Math.PI / 4 + radians(lat) / 2)) / (2 * Math.PI),
];
const depuisMercator = ([x, y]) => [
  x * 360 - 180,
  (Math.atan(Math.exp((0.5 - y) * 2 * Math.PI)) * 360) / Math.PI - 90,
];

// Position d'un point à l'écran, en pixels depuis le centre (x vers la droite,
// y vers le bas), ou null s'il est derrière la caméra. La caméra regarde vers
// le nord ; `recul` est sa distance au centre de la carte, en pixels.
const versEcran = ([x, y], [cx, cy], echelle, recul, pente) => {
  const est = (x - cx) * echelle;
  const sud = (y - cy) * echelle;
  const profondeur = recul - sud * Math.sin(pente);
  if (profondeur <= 0) return null;
  return [
    (est * recul) / profondeur,
    (sud * Math.cos(pente) * recul) / profondeur,
  ];
};

const reculCamera = (hauteur, champ) =>
  hauteur / 2 / Math.tan(radians(champ) / 2);

// Valeur entre min et max où une fonction décroissante passe par zéro.
const zero = (fonction, min, max) => {
  let bas = min;
  let haut = max;
  for (let i = 0; i < 30; i += 1) {
    const milieu = (bas + haut) / 2;
    if (fonction(milieu) > 0) bas = milieu;
    else haut = milieu;
  }
  return (bas + haut) / 2;
};

// Centre et zoom qui montrent tous les points dans une vue inclinée, nord en
// haut, avec une marge en pixels sur chaque bord. `champ` est l'angle de vue
// vertical de la caméra (36,87° par défaut dans MapLibre).
function cadrageIncline(
  coordonnees = [],
  {
    largeur,
    hauteur,
    marge = 0,
    inclinaison = 60,
    champ = 36.87,
    zoomMax = 16,
  } = {}
) {
  if (coordonnees.length === 0 || !(largeur > 0) || !(hauteur > 0)) return null;
  // Un long tracé est allégé : quelques centaines de points suffisent à cadrer.
  const pas = Math.ceil(coordonnees.length / POINTS_MAX_CADRAGE);
  const points = coordonnees
    .filter((_, i) => i % pas === 0 || i === coordonnees.length - 1)
    .map(versMercator);
  const xs = points.map(point => point[0]);
  const ys = points.map(point => point[1]);
  const demiLargeur = Math.max(largeur / 2 - marge, 1);
  const demiHauteur = Math.max(hauteur / 2 - marge, 1);
  const recul = reculCamera(hauteur, champ);
  const pente = radians(inclinaison);

  // Étendue à l'écran, sur un axe (0 : horizontal, 1 : vertical).
  const etendue = (centre, echelle, axe) => {
    let min = Infinity;
    let max = -Infinity;
    for (const point of points) {
      const ecran = versEcran(point, centre, echelle, recul, pente);
      if (!ecran) return { min: 0, max: Infinity };
      min = Math.min(min, ecran[axe]);
      max = Math.max(max, ecran[axe]);
    }
    return { min, max };
  };
  const desequilibre = ({ min, max }) => min + max;

  // Pour un zoom donné, le centre qui laisse autant de place en haut qu'en bas
  // et à gauche qu'à droite, puis la place prise à l'écran.
  const centrer = zoom => {
    const echelle = TAILLE_TUILE * 2 ** zoom;
    const cy = zero(
      y => desequilibre(etendue([xs[0], y], echelle, 1)),
      Math.min(...ys),
      Math.max(...ys)
    );
    const cx = zero(
      x => desequilibre(etendue([x, cy], echelle, 0)),
      Math.min(...xs),
      Math.max(...xs)
    );
    const horizontal = etendue([cx, cy], echelle, 0);
    const vertical = etendue([cx, cy], echelle, 1);
    return {
      centre: [cx, cy],
      tient: horizontal.max <= demiLargeur && vertical.max <= demiHauteur,
    };
  };

  let zoom = zoomMax;
  let resultat = centrer(zoom);
  if (!resultat.tient) {
    let bas = 0;
    let haut = zoomMax;
    for (let i = 0; i < 24; i += 1) {
      const milieu = (bas + haut) / 2;
      if (centrer(milieu).tient) bas = milieu;
      else haut = milieu;
    }
    zoom = bas;
    resultat = centrer(zoom);
  }
  return { center: depuisMercator(resultat.centre), zoom };
}

// Écart signé le plus court entre deux caps, en degrés (de −180 à 180) : passer
// de 350° à 10° donne +20, pas −340.
const ecartAngle = (de, vers) =>
  ((((vers - de + 180) % 360) + 360) % 360) - 180;

// Parcours le long du tracé, dans le sens de la marche (du premier point au
// dernier). pointA(km) donne la position à une distance du départ ; capA(km)
// la direction suivie à cet endroit, mesurée sur les avanceKm suivants pour ne
// pas trembler à chaque petit virage. cumulKm[i] : distance du départ au
// point i.
function preparerParcours(coordonnees = []) {
  const cumulKm = [0];
  for (let i = 1; i < coordonnees.length; i += 1) {
    cumulKm.push(cumulKm[i - 1] + distance(coordonnees[i - 1], coordonnees[i]));
  }
  const longueurKm = cumulKm[cumulKm.length - 1];

  const pointA = km => {
    if (coordonnees.length === 0) return null;
    const cible = borner(km, 0, longueurKm);
    // Recherche du tronçon qui contient la distance voulue.
    let bas = 0;
    let haut = cumulKm.length - 1;
    while (haut - bas > 1) {
      const milieu = (bas + haut) >> 1;
      if (cumulKm[milieu] <= cible) bas = milieu;
      else haut = milieu;
    }
    const [lng1, lat1] = coordonnees[bas];
    const [lng2, lat2] = coordonnees[haut];
    const troncon = cumulKm[haut] - cumulKm[bas];
    const part = troncon > 0 ? (cible - cumulKm[bas]) / troncon : 0;
    return [lng1 + (lng2 - lng1) * part, lat1 + (lat2 - lat1) * part];
  };

  const capA = (km, avanceKm = 0.12) => {
    if (longueurKm <= 0) return 0;
    // En fin de parcours, on garde la direction des derniers mètres.
    const depuis = borner(km, 0, Math.max(0, longueurKm - avanceKm));
    return bearing(
      pointA(depuis),
      pointA(Math.min(longueurKm, depuis + avanceKm))
    );
  };

  return { longueurKm, cumulKm, pointA, capA };
}

// Le tracé coupé en petits morceaux consécutifs d'au plus pasKm, pour le
// faire apparaître au fil du survol : chaque morceau est montré ou caché à
// part. Un morceau reprend les points d'origine qu'il contient (les virages
// restent dessinés à l'identique) et empiète un peu sur le suivant, pour
// qu'aucun jour n'apparaisse entre deux morceaux. Au plus maxMorceaux, car
// tout cacher d'un coup au départ du survol coûte en proportion : une longue
// ligne a des morceaux plus longs.
function morcelerTrace(
  coordonnees = [],
  { pasKm = 0.003, maxMorceaux = 3000, chevauchementKm = 0.0005 } = {}
) {
  const { longueurKm, cumulKm, pointA } = preparerParcours(coordonnees);
  if (coordonnees.length < 2 || !(longueurKm > 0)) return [];
  const nombre = Math.min(
    maxMorceaux,
    Math.max(1, Math.ceil(longueurKm / pasKm - 1e-9))
  );
  const dernier = cumulKm.length - 1;
  const morceaux = [];
  let sommet = 1;
  for (let k = 0; k < nombre; k += 1) {
    const debutKm = (longueurKm * k) / nombre;
    const finKm = (longueurKm * (k + 1)) / nombre;
    const jusquaKm = Math.min(longueurKm, finKm + chevauchementKm);
    while (sommet < dernier && cumulKm[sommet] <= debutKm) sommet += 1;
    const points = [pointA(debutKm)];
    for (let j = sommet; j < dernier && cumulKm[j] < jusquaKm; j += 1) {
      points.push(coordonnees[j]);
    }
    points.push(pointA(jusquaKm));
    morceaux.push({ debutKm, finKm, coordonnees: points });
  }
  return morceaux;
}

// --- Tirets du retour ---------------------------------------------------------
// Les tirets de MapLibre (line-dasharray) repartent de zéro à chaque morceau du
// tracé : sur des morceaux de 3 m, ils ne se verraient pas. Les tirets du
// retour sont donc faits de morceaux : quelques-uns montrés, quelques-uns
// cachés. Un tiret fixé au sol serait énorme de près et invisible de loin : il
// existe en NIVEAUX_TIRETS tailles, qui doublent d'un niveau à l'autre, et la
// carte prend celle qui convient à son zoom (voir carte3d). Au niveau 0, un
// tiret de 12 m et un espace de 9 m : à peu près les proportions de la carte
// 2D (10 et 8 px).
const NIVEAUX_TIRETS = 6;

// Pour chaque morceau, les niveaux où il tombe dans un espace entre deux tirets
// (bit n pour le niveau n) : 0 pour l'aller. debut : indice du premier morceau
// du retour, null sans retour différent. longueurMorceauKm : longueur commune
// des morceaux (voir morcelerTrace). Le motif part du début du retour.
function trousDesTirets(
  nombre,
  debut,
  longueurMorceauKm,
  { tiretM = 12, espaceM = 9, niveaux = NIVEAUX_TIRETS } = {}
) {
  const trous = new Array(Math.max(0, nombre)).fill(0);
  if (debut === null || debut === undefined || debut < 0 || !(longueurMorceauKm > 0)) {
    return trous;
  }
  const longueurM = longueurMorceauKm * 1000;
  const motifs = Array.from({ length: niveaux }, (_, niveau) => {
    const tiret = Math.max(1, Math.round((tiretM * 2 ** niveau) / longueurM));
    const espace = Math.max(1, Math.round((espaceM * 2 ** niveau) / longueurM));
    return { tiret, periode: tiret + espace };
  });
  for (let k = debut; k < nombre; k += 1) {
    trous[k] = motifs.reduce(
      (masque, { tiret, periode }, niveau) =>
        (k - debut) % periode >= tiret ? masque | (1 << niveau) : masque,
      0
    );
  }
  return trous;
}

// --- Lieux des cibles desservis par chaque arrêt -------------------------------

// Un lieu est desservi par un arrêt à moins de rayonM : même règle que C1 (voir
// lieuxDesservis). arrets et lieux en [longitude, latitude], les arrêts dans
// l'ordre du trajet. parArret[i] : indices des lieux desservis par l'arrêt i ;
// arretsDuLieu[p] : arrêts qui desservent le lieu p, le premier atteint en tête
// (vide s'il n'est pas desservi).
function lieuxDesArrets(arrets = [], lieux = [], rayonM = 400) {
  const parArret = arrets.map(() => []);
  const arretsDuLieu = lieux.map(() => []);
  if (!(rayonM > 0)) return { parArret, arretsDuLieu };
  const positions = lieux.map(lieu => (Array.isArray(lieu) ? versLatLng(lieu) : null));
  arrets.forEach((arret, i) => {
    if (!Array.isArray(arret)) return;
    const position = versLatLng(arret);
    positions.forEach((lieu, p) => {
      if (lieu && distanceM(position, lieu) <= rayonM) {
        parArret[i].push(p);
        arretsDuLieu[p].push(i);
      }
    });
  });
  return { parArret, arretsDuLieu };
}

// Nombre de valeurs (rangées par ordre croissant) qui ne dépassent pas limite.
function nombreJusqua(valeurs = [], limite) {
  let bas = 0;
  let haut = valeurs.length;
  while (bas < haut) {
    const milieu = (bas + haut) >> 1;
    if (valeurs[milieu] <= limite) bas = milieu + 1;
    else haut = milieu;
  }
  return bas;
}

// Point du tronçon [a, b] le plus proche de p : distance en km et position le
// long du tracé (kmA et kmB : positions de a et b). Calcul à plat autour de p,
// assez précis à l'échelle d'une commune.
const projeterSurTroncon = (p, a, b, kmA, kmB) => {
  const kmParDegreLng = 111.32 * Math.cos(radians(p[1]));
  const kmParDegreLat = 110.574;
  const ax = (a[0] - p[0]) * kmParDegreLng;
  const ay = (a[1] - p[1]) * kmParDegreLat;
  const dx = (b[0] - a[0]) * kmParDegreLng;
  const dy = (b[1] - a[1]) * kmParDegreLat;
  const longueur2 = dx * dx + dy * dy;
  const t = longueur2 > 0 ? borner(-(ax * dx + ay * dy) / longueur2, 0, 1) : 0;
  return {
    distance: Math.hypot(ax + t * dx, ay + t * dy),
    km: kmA + t * (kmB - kmA),
  };
};

// Position de chaque arrêt le long du tracé, en km depuis le départ, dans
// l'ordre de la ligne. Une ligne peut repasser près d'un arrêt (aller-retour,
// boucle) : on retient, pour l'ensemble des arrêts, les passages les plus
// proches qui respectent l'ordre des arrêts. Les positions vont donc toujours
// croissant. points : [longitude, latitude] de chaque arrêt.
function kmDesArrets(coordonnees = [], points = []) {
  if (points.length === 0) return [];
  const { cumulKm } = preparerParcours(coordonnees);
  const troncons = coordonnees.length - 1;
  if (troncons < 1) return points.map(() => 0);

  // Programmation dynamique : cout[j] est le plus petit total des distances
  // quand l'arrêt courant est placé sur le tronçon j et les précédents sur des
  // tronçons qui ne viennent pas après j.
  const kms = [];
  const liens = [];
  let coutPrecedent = null;
  for (const point of points) {
    const kmsArret = new Float64Array(troncons);
    const cout = new Float64Array(troncons);
    const lien = new Int32Array(troncons);
    let meilleur = Infinity;
    let indiceMeilleur = -1;
    for (let j = 0; j < troncons; j += 1) {
      const { distance: ecart, km } = projeterSurTroncon(
        point,
        coordonnees[j],
        coordonnees[j + 1],
        cumulKm[j],
        cumulKm[j + 1]
      );
      kmsArret[j] = km;
      if (coutPrecedent && coutPrecedent[j] < meilleur) {
        meilleur = coutPrecedent[j];
        indiceMeilleur = j;
      }
      cout[j] = ecart + (coutPrecedent ? meilleur : 0);
      lien[j] = indiceMeilleur;
    }
    kms.push(kmsArret);
    liens.push(lien);
    coutPrecedent = cout;
  }

  let j = 0;
  for (let k = 1; k < troncons; k += 1) {
    if (coutPrecedent[k] < coutPrecedent[j]) j = k;
  }
  const resultat = new Array(points.length);
  for (let i = points.length - 1; i >= 0; i -= 1) {
    resultat[i] = kms[i][j];
    j = liens[i][j];
  }
  // Deux arrêts sur le même tronçon peuvent sortir dans le désordre.
  for (let i = 1; i < resultat.length; i += 1) {
    resultat[i] = Math.max(resultat[i], resultat[i - 1]);
  }
  return resultat;
}

// Durée et hauteur du survol : environ 12 secondes par kilomètre, entre
// 30 secondes et 2 minutes. La caméra suit le trajet d'assez près ; une ligne
// longue est survolée plus vite, donc d'un peu plus haut (zoom plus petit)
// pour que le défilement reste confortable.
// Un niveau de zoom divise la distance de la caméra par deux : +0,6 la
// rapproche d'un tiers (×0,66) par rapport aux anciens réglages (16,9 et 15,1).
const ZOOM_SURVOL_MAX = 17.5;
const ZOOM_SURVOL_MIN = 15.7;

function reglagesSurvol(longueurKm) {
  const dureeS = borner(longueurKm * 12, 30, 120);
  const vitesseMs = (longueurKm * 1000) / dureeS;
  const zoom = borner(
    ZOOM_SURVOL_MAX - Math.log2(Math.max(1, vitesseMs / 85)),
    ZOOM_SURVOL_MIN,
    ZOOM_SURVOL_MAX
  );
  // Zoom entier obligatoire : avec le relief, MapLibre ne retrouve l'altitude
  // du sol que pour un zoom entier. Sur un zoom fractionnaire il la fixe à 0
  // et la caméra passe sous le terrain (on ne voit plus que le ciel).
  return { dureeS, zoom: Math.round(zoom) };
}

// Distance de la caméra laissée à la personne (molette, pincement, boutons).
// Au plus près, zoom 18 : sur un petit écran et caméra inclinée au maximum,
// elle reste à plus de 35 m du sol, au-dessus des bâtiments. Au plus loin,
// 1,5 niveau derrière la vue d'ensemble (à peu près trois fois plus loin) :
// le trajet reste reconnaissable.
const ZOOM_MAX_CAMERA = 18;
const RECUL_MAX = 1.5;

const zoomMinimal = zoomEnsemble =>
  Math.max(0, Math.min(zoomEnsemble, ZOOM_MAX_CAMERA) - RECUL_MAX);

// =============================================================================
// Vue à bord : calculs du regard du chauffeur
// (d'après utils/vueBord.js)
// =============================================================================

// Vue « à bord » de la vue 3D : celle du chauffeur, à hauteur des yeux,
// regard droit devant. Calculs sans MapLibre, testés à part (voir carte3d).

// survol : caméra au-dessus du trajet (vue d'origine) ; chauffeur : à bord du
// bus, à hauteur des yeux.
const POINTS_DE_VUE = ['survol', 'chauffeur'];

// Hauteur des yeux au-dessus de la route, en mètres, et inclinaison du
// regard (90° : horizontal). Le chauffeur, assis haut à l'avant d'un minibus,
// regarde un peu vers la route.
const REGARD = {
  chauffeur: { hauteurM: 2.1, inclinaison: 84, inclinaisonMax: 87 },
};

// Le regard suit la pente des prochains mètres. À l'approche du terminus,
// la correction s'atténue à mesure que la distance observable diminue.
function inclinaisonRoute(sol, solDevant, distanceM) {
  const { inclinaison, inclinaisonMax } = REGARD.chauffeur;
  if (!(distanceM > 0) || !Number.isFinite(sol) || !Number.isFinite(solDevant)) return inclinaison;
  const pente = Math.atan2(solDevant - sol, Math.max(distanceM, 20));
  return borner(inclinaison + (pente * 180) / Math.PI, 74, inclinaisonMax);
}

// Extrait les vrais virages du tracé entre deux distances, même lorsque
// les deux extrémités se trouvent au milieu du même tronçon.
function portionDuTrace(coordonnees, parcours, debutKm, finKm) {
  const { cumulKm, pointA } = parcours;
  return [
    pointA(debutKm),
    ...coordonnees.slice(nombreJusqua(cumulKm, debutKm), nombreJusqua(cumulKm, finKm - 1e-9)),
    pointA(finKm),
  ];
}

// Champ de vision vertical à bord, en degrés : environ 85° en largeur, comme
// un pare-brise vu du siège, sans déformer l'image. Il reste entre 45° et 72° :
// sur un téléphone tenu en hauteur, la vue est donc plus étroite.
function champVerticalBord(
  largeur,
  hauteur,
  { champHorizontal = 85, min = 45, max = 72 } = {}
) {
  if (!(largeur > 0) || !(hauteur > 0)) return min;
  const demi = (champHorizontal * Math.PI) / 360;
  const vertical =
    (2 * Math.atan(Math.tan(demi) / (largeur / hauteur)) * 180) / Math.PI;
  return borner(vertical, min, max);
}

// Vitesse à bord, en part de la vitesse de croisière : le bus ralentit à
// l'approche d'un arrêt et repart doucement, sur ralentiKm de part et
// d'autre (racine carrée : il freine d'abord peu, puis plus franchement). Il
// ne descend jamais sous `minimum`, pour toujours finir par arriver.
function facteurVitesse(
  distanceAvantKm,
  distanceArriereKm,
  { ralentiKm = 0.06, minimum = 0.15 } = {}
) {
  const proche = Math.min(distanceAvantKm, distanceArriereKm);
  if (Number.isNaN(proche)) return 1;
  return borner(Math.sqrt(Math.max(proche, 0) / ralentiKm), minimum, 1);
}

// Indice du prochain arrêt où le bus marque une halte : le premier après km,
// sans compter ceux à moins de ecartKm de la dernière halte (deux arrêts
// presque au même endroit, comme le terminus de l'aller et le premier arrêt
// du retour, ne font qu'une halte). kmsArrets : positions croissantes le long
// du trajet. -1 s'il n'y en a plus.
function prochaineHalte(
  kmsArrets = [],
  km = 0,
  derniereHalteKm = -Infinity,
  ecartKm = 0.01
) {
  return kmsArrets.findIndex(
    position => position > km + 1e-9 && position - derniereHalteKm >= ecartKm
  );
}

// Altitude du sol sous la caméra. Là où le relief n'est pas encore chargé,
// MapLibre répond 0 : on garde alors la dernière altitude connue, pour ne pas
// enfoncer la caméra sous les collines le temps d'un chargement.
function solConnu(valeur, dernier = null) {
  if (Number.isFinite(valeur) && (valeur !== 0 || dernier === null)) {
    return valeur;
  }
  return dernier ?? 0;
}

// =============================================================================
// Lumière et couleurs, jour et nuit (calculs purs)
// (d'après utils/ambiance3d.js)
// =============================================================================

// Lumière et couleurs de la vue 3D, de jour et de nuit, et passage progressif
// de l'une à l'autre. Fonctions pures : rien ici ne dépend de MapLibre.

// D'où viennent le soleil et la lune : azimut en degrés depuis le nord, sens
// horaire (250° : ouest-sud-ouest), et angle avec la verticale (40° : astre
// à 50° au-dessus de l'horizon). La même direction sert aux bâtiments, à
// l'ombrage du relief et aux ombres portées : tout reste cohérent.
const ASTRE = { azimut: 250, polaire: 40 };

// Valeurs qui changent entre le jour et la nuit.
// - lumiere : couleur et intensité du soleil (blanc chaud) ou de la lune
//   (bleutée), sur les bâtiments.
// - ciel : couleur au zénith et à l'horizon, brouillard au loin. La nuit, le
//   haut du ciel est presque transparent : on voit au travers le fond étoilé
//   posé derrière la carte.
// - brume : brume lointaine, en haut de l'écran.
// - voile : opacité du voile bleu nuit posé sur le sol.
// - etoiles : opacité du fond étoilé.
const AMBIANCES = {
  jour: {
    lumiere: { couleur: '#fff3e0', intensite: 0.4 },
    ciel: { zenith: '#5b9fe3', horizon: '#d5e6f3', brouillard: '#e2e9ef' },
    brume: 'rgba(222, 231, 239, 0.75)',
    voile: 0,
    etoiles: 0,
  },
  nuit: {
    lumiere: { couleur: '#aebfff', intensite: 0.3 },
    ciel: {
      zenith: 'rgba(6, 12, 32, 0.12)',
      horizon: '#26304f',
      brouillard: '#121a30',
    },
    brume: 'rgba(9, 15, 34, 0.85)',
    voile: 0.8,
    etoiles: 1,
  },
};

// Les lampadaires s'allument d'un coup quand la nuit est à moitié tombée, et
// s'éteignent au même moment le matin (les fenêtres, elles, s'éclairent en
// fondu pendant tout le passage).
const SEUIL_ALLUMAGE = 0.55;

// Accélère puis ralentit (même courbe que les transitions de MapLibre).
function lisser(part) {
  if (part <= 0) return 0;
  if (part >= 1) return 1;
  const carre = part * part;
  const cube = carre * part;
  return 4 * (part < 0.5 ? cube : 3 * (part - carre) + cube - 0.75);
}

// '#rgb', '#rrggbb', 'rgb(r, g, b)' ou 'rgba(r, g, b, a)' → [r, g, b, a]
// (r, g, b de 0 à 255, a de 0 à 1) ; null pour tout autre texte.
function lireCouleur(texte) {
  if (typeof texte !== 'string') return null;
  const valeur = texte.trim().toLowerCase();
  const court = /^#([0-9a-f]{3})$/.exec(valeur);
  if (court) {
    return [...court[1]].map(c => Number.parseInt(c + c, 16)).concat(1);
  }
  const long = /^#([0-9a-f]{6})$/.exec(valeur);
  if (long) {
    return [0, 2, 4]
      .map(i => Number.parseInt(long[1].slice(i, i + 2), 16))
      .concat(1);
  }
  const fonction = /^rgba?\(([^)]*)\)$/.exec(valeur);
  if (!fonction) return null;
  const parts = fonction[1].split(',').map(part => Number(part.trim()));
  if (parts.length < 3 || parts.length > 4 || !parts.every(Number.isFinite)) {
    return null;
  }
  return [parts[0], parts[1], parts[2], parts[3] ?? 1];
}

const ecrireCouleur = ([r, g, b, a]) =>
  `rgba(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)}, ${
    Math.round(a * 1000) / 1000
  })`;

// Couleur intermédiaire, écrite en rgba(…). Une couleur illisible laisse
// l'autre telle quelle.
function melangerCouleurs(de, vers, part) {
  const a = lireCouleur(de);
  const b = lireCouleur(vers);
  if (!a || !b) return part < 0.5 ? de : vers;
  return ecrireCouleur(a.map((valeur, i) => valeur + (b[i] - valeur) * part));
}

// Mélange récursif de deux valeurs de même forme : nombres, couleurs, objets.
const melanger = (de, vers, part) => {
  if (typeof de === 'number') return de + (vers - de) * part;
  if (typeof de === 'string') return melangerCouleurs(de, vers, part);
  return Object.fromEntries(
    Object.keys(de).map(cle => [cle, melanger(de[cle], vers[cle], part)])
  );
};

// Ambiance à un moment du passage : 0 = jour, 1 = nuit.
const ambianceA = niveau =>
  melanger(AMBIANCES.jour, AMBIANCES.nuit, borner(niveau, 0, 1));

// Force de la brume posée en haut de l'écran. Elle grandit avec
// l'inclinaison (le haut de l'écran montre alors des lieux plus lointains),
// puis s'efface entre 60° et 70°, pendant que le brouillard de MapLibre, qui
// n'existe qu'au-delà de 60°, prend le relais.
function forceBrume(inclinaison) {
  const montee = borner((inclinaison - 30) / 30, 0, 1);
  const relais = 1 - borner((inclinaison - 60) / 10, 0, 1);
  return montee * relais;
}

// Ombre portée au sol par un bâtiment de hauteurM mètres : décalage de son
// pied, en mètres [vers l'est, vers le sud], à l'opposé de la lumière.
function ombreAuSol({ azimut, polaire, hauteurM }) {
  const longueur = hauteurM * Math.tan(radians(borner(polaire, 0, 80)));
  const direction = radians(azimut + 180);
  return [longueur * Math.sin(direction), -longueur * Math.cos(direction)];
}

// Mètres couverts par un pixel de la carte (tuiles de 512 px).
const metresParPixel = (latitude, zoom) =>
  (40075016.686 * Math.cos(radians(latitude))) / (512 * 2 ** zoom);

// Décalage de l'ombre en pixels, pour fill-translate : il double à chaque
// niveau de zoom, si bien que l'ombre garde la même longueur au sol.
function translationOmbre(ombre, latitude) {
  const zoom = 14;
  const parPixel = metresParPixel(latitude, zoom);
  const depart = ombre.map(metres => metres / parPixel);
  return [
    'interpolate',
    ['exponential', 2],
    ['zoom'],
    zoom,
    ['literal', depart],
    zoom + 8,
    ['literal', depart.map(pixels => pixels * 256)],
  ];
}

// Opacité multipliée par un facteur : un nombre, ou une interpolation selon
// le zoom (seules ses valeurs changent).
function multiplierOpacite(opacite, facteur) {
  if (typeof opacite === 'number') return opacite * facteur;
  if (Array.isArray(opacite) && opacite[0] === 'interpolate') {
    const [nom, type, entree, ...paliers] = opacite;
    return [
      nom,
      type,
      entree,
      ...paliers.map((valeur, i) => (i % 2 === 1 ? valeur * facteur : valeur)),
    ];
  }
  return opacite;
}

// =============================================================================
// Forme du bus 3D (calculs purs)
// (d'après utils/bus3d.js)
// =============================================================================

// Bus de la vue 3D : sa forme, et la matrice qui le pose sur la carte.
// Fonctions pures, sans WebGL ni MapLibre.
//
// Repère du bus, en mètres : x vers sa droite, y vers l'avant, z vers le
// haut ; origine au sol, au milieu du bus.

// Dimensions d'un bus urbain (12 m sur 2,55 m, 3,2 m de haut).
const DEMI_LONGUEUR = 6;
const DEMI_LARGEUR = 1.275;

// Couleur [r, v, b] de 0 à 1.
const rvb = couleur => {
  const [r, v, b] = lireCouleur(couleur) ?? [128, 128, 128];
  return [r / 255, v / 255, b / 255];
};

// Une valeur par sommet : position (3), normale (3), couleur de jour (3),
// couleur propre la nuit (3) et part de cette couleur la nuit (1 : phares,
// feux et vitres éclairées ; 0 : simplement éclairé par la lune).

// Rectangle (deux triangles) de quatre coins donnés dans l'ordre du tour.
const rectangle = (coins, normale, jour, nuit, emission) =>
  [0, 1, 2, 0, 2, 3].flatMap(i => [
    ...coins[i],
    ...normale,
    ...jour,
    ...nuit,
    emission,
  ]);

// Pavé sans face du dessous : cinq rectangles.
const pave = ([x0, x1], [y0, y1], [z0, z1], jour, nuit = jour, emission = 0) =>
  [
    rectangle(
      [
        [x0, y0, z1],
        [x1, y0, z1],
        [x1, y1, z1],
        [x0, y1, z1],
      ],
      [0, 0, 1],
      jour,
      nuit,
      emission
    ),
    rectangle(
      [
        [x0, y1, z0],
        [x1, y1, z0],
        [x1, y1, z1],
        [x0, y1, z1],
      ],
      [0, 1, 0],
      jour,
      nuit,
      emission
    ),
    rectangle(
      [
        [x0, y0, z0],
        [x1, y0, z0],
        [x1, y0, z1],
        [x0, y0, z1],
      ],
      [0, -1, 0],
      jour,
      nuit,
      emission
    ),
    rectangle(
      [
        [x1, y0, z0],
        [x1, y1, z0],
        [x1, y1, z1],
        [x1, y0, z1],
      ],
      [1, 0, 0],
      jour,
      nuit,
      emission
    ),
    rectangle(
      [
        [x0, y0, z0],
        [x0, y1, z0],
        [x0, y1, z1],
        [x0, y0, z1],
      ],
      [-1, 0, 0],
      jour,
      nuit,
      emission
    ),
  ].flat();

// Feu (phare ou feu arrière) : petit rectangle collé à l'avant ou à l'arrière.
const feu = (cote, avant, jour, nuit) => {
  const y = avant ? DEMI_LONGUEUR + 0.02 : -DEMI_LONGUEUR - 0.02;
  const [xa, xb] = cote > 0 ? [0.75, 1.15] : [-1.15, -0.75];
  return rectangle(
    [
      [xa, y, 0.55],
      [xb, y, 0.55],
      [xb, y, 0.85],
      [xa, y, 0.85],
    ],
    [0, avant ? 1 : -1, 0],
    jour,
    nuit,
    1
  );
};

// Sommets du bus : châssis sombre, caisse dans la couleur de l'étude,
// bandeau vitré (éclairé de l'intérieur la nuit), toit de la même couleur en
// plus clair (c'est lui qu'on voit surtout, vu d'en haut), phares et feux.
function geometrieBus(couleur) {
  const caisse = rvb(couleur);
  const toit = caisse.map(c => c + (1 - c) * 0.35);
  const l = DEMI_LONGUEUR;
  const w = DEMI_LARGEUR;
  return new Float32Array([
    ...pave(
      [-w + 0.15, w - 0.15],
      [-l + 0.6, l - 0.6],
      [0.05, 0.4],
      rvb('#22262c')
    ),
    ...pave([-w, w], [-l, l], [0.4, 1.9], caisse),
    ...pave([-w, w], [-l, l], [1.9, 2.85], rvb('#2c3644'), rvb('#ffd98a'), 0.9),
    ...pave([-w, w], [-l, l], [2.85, 3.2], toit),
    ...feu(1, true, rvb('#e6ebf0'), rvb('#fff6d8')),
    ...feu(-1, true, rvb('#e6ebf0'), rvb('#fff6d8')),
    ...feu(1, false, rvb('#a51d25'), rvb('#ff3b30')),
    ...feu(-1, false, rvb('#a51d25'), rvb('#ff3b30')),
  ]);
}

// Faisceaux des phares, posés sur la chaussée devant le bus : position (3)
// et force de la lumière (1), forte près du bus, nulle au bout.
const PORTEE_FAISCEAU_M = 16;

function faisceauxBus() {
  const y0 = DEMI_LONGUEUR + 0.2;
  const y1 = DEMI_LONGUEUR + PORTEE_FAISCEAU_M;
  const z = 0.15;
  return new Float32Array(
    [-0.95, 0.95].flatMap(x => {
      const proches = [
        [x - 0.35, y0, z, 0.9],
        [x + 0.35, y0, z, 0.9],
      ];
      const lointains = [
        [x + 2.6, y1, z, 0],
        [x - 2.6, y1, z, 0],
      ];
      const [a, b] = proches;
      const [c, d] = lointains;
      return [a, b, c, a, c, d].flat();
    })
  );
}

// Produit de deux matrices 4 × 4 rangées colonne par colonne (comme WebGL).
function multiplierMatrices(a, b) {
  const resultat = new Array(16).fill(0);
  for (let colonne = 0; colonne < 4; colonne += 1) {
    for (let ligne = 0; ligne < 4; ligne += 1) {
      let somme = 0;
      for (let k = 0; k < 4; k += 1) {
        somme += a[k * 4 + ligne] * b[colonne * 4 + k];
      }
      resultat[colonne * 4 + ligne] = somme;
    }
  }
  return resultat;
}

// Matrice qui pose le bus sur la carte : origine [x, y, z] en coordonnées
// Mercator (x vers l'est, y vers le sud, z vers le haut), cap en degrés
// (0 = nord, sens horaire), pente en degrés (positive en montée), et
// `metre` : la longueur d'un mètre en unités Mercator, déjà multipliée par
// l'échelle voulue.
function matriceBus({ x, y, z, cap, pente = 0, metre }) {
  const t = radians(cap);
  const p = radians(pente);
  const droite = [Math.cos(t), Math.sin(t), 0];
  const avant = [
    Math.sin(t) * Math.cos(p),
    -Math.cos(t) * Math.cos(p),
    Math.sin(p),
  ];
  const haut = [
    -Math.sin(t) * Math.sin(p),
    Math.cos(t) * Math.sin(p),
    Math.cos(p),
  ];
  return [
    ...droite.map(v => v * metre),
    0,
    ...avant.map(v => v * metre),
    0,
    ...haut.map(v => v * metre),
    0,
    x,
    y,
    z,
    1,
  ];
}

// Direction vers la lumière dans le repère du bus : la lumière vient de
// l'azimut donné (degrés depuis le nord, sens horaire) et fait l'angle
// polaire donné avec la verticale.
function lumiereDansLeBus({ azimut, polaire }, cap) {
  const a = radians(azimut);
  const p = radians(polaire);
  const est = Math.sin(a) * Math.sin(p);
  const nord = Math.cos(a) * Math.sin(p);
  const t = radians(cap);
  return [
    est * Math.cos(t) - nord * Math.sin(t),
    est * Math.sin(t) + nord * Math.cos(t),
    Math.cos(p),
  ];
}

// Pente en degrés entre l'arrière et l'avant du bus, d'après l'altitude du
// sol sous chacun (mètres) et leur écart (mètres).
const penteEntre = (altitudeArriere, altitudeAvant, ecartM) =>
  (Math.atan2(altitudeAvant - altitudeArriere, ecartM) * 180) / Math.PI;

const LONGUEUR_BUS_M = DEMI_LONGUEUR * 2;

// =============================================================================
// Ambiance jour / nuit installée sur la carte
// (d'après components/etudeLigne/ambianceCarte3d.js)
// =============================================================================

// Jour et nuit de la carte 3D : soleil ou lune, ciel, brouillard et brume
// lointaine, ombres portées des bâtiments, voile nocturne, lampadaires,
// fenêtres éclairées et ciel étoilé. Le passage de l'un à l'autre dure 1,5 s.
//
// Avec le relief, MapLibre peint les couches posées au sol (fond de carte,
// routes, ombrage) dans des textures qu'il garde tant que le style ne change
// pas. Tout changement de style les fait repeindre : à chaque image, cela
// ferait tomber le survol à 6 images par seconde (mesuré sur Intel UHD 630).
// Le passage est donc construit pour ne toucher au style que deux fois :
// - au départ, pour les bâtiments et les textes, qui suivent ensuite les
//   transitions de MapLibre (ils ne sont pas peints sur le relief) ;
// - quand la nuit est à moitié tombée, pour allumer ou éteindre les
//   lampadaires.
// Le reste change à chaque image sans toucher au style : la lumière, le ciel,
// le voile nocturne (une couche WebGL à nous, dessinée par-dessus le sol), la
// brume et les étoiles (des éléments de la page).

const DUREE_BASCULE_MS = 1500;
const IMMEDIAT = { duration: 0, delay: 0 };
const PROGRESSIF = { duration: DUREE_BASCULE_MS, delay: 0 };
// Valeurs déjà connues pour valides : réglées à chaque image, sans contrôle.
const SANS_CONTROLE = { validate: false };

// Couche des ombres portées des bâtiments (cachée à bord du bus, voir carte3d).
const ID_OMBRES = 'ambiance-ombres';

const ID = {
  ombres: ID_OMBRES,
  voile: 'ambiance-voile',
  lueur: 'ambiance-lueur-rues',
  lampadaires: 'ambiance-lampadaires',
  batimentsNuit: 'ambiance-batiments-nuit',
  imageLampadaire: 'ambiance-lampadaire',
  imageFenetres: 'ambiance-fenetres',
};

// Ombrage du relief, éclairé par le même astre que les bâtiments : pentes à
// l'ombre bleutées, comme sous un ciel clair, pentes au soleil réchauffées.
const RELIEF = {
  'hillshade-illumination-anchor': 'map',
  'hillshade-illumination-direction': ASTRE.azimut,
  'hillshade-illumination-altitude': 90 - ASTRE.polaire,
  'hillshade-shadow-color': '#3f4b60',
  'hillshade-highlight-color': 'rgba(255, 246, 228, 0.5)',
  'hillshade-exaggeration': 0.35,
};

// Ombre portée : hauteur de la plupart des bâtiments de la carte
// (OpenStreetMap donne rarement la hauteur, elle vaut alors 5 m). Plus légère
// de loin, comme les bâtiments eux-mêmes ; la nuit, le voile l'estompe.
const HAUTEUR_OMBRE_M = 5;
const OPACITE_OMBRES = ['interpolate', ['linear'], ['zoom'], 14, 0.1, 16, 0.3];
const OPACITE_LUEUR = 0.4;
const OPACITE_LAMPADAIRES = 0.95;

const CIEL_FIXE = {
  'sky-horizon-blend': 0.7,
  'horizon-fog-blend': 0.5,
  // Le brouillard ne gagne que la moitié la plus lointaine du paysage.
  'fog-ground-blend': 0.55,
};

const COULEUR_VOILE = [6, 16, 42];

// Textes clairs sur halo sombre. Seuls les textes dont le style fixe la
// couleur changent : les numéros de route, écrits en noir dans leur
// cartouche blanc, restent lisibles tels quels.
const TEXTES_NUIT = {
  'text-color': '#dbe4f3',
  'text-halo-color': 'rgba(8, 14, 32, 0.9)',
};
// Icônes et cartouches des routes, un peu moins éblouissants.
const ICONES_NUIT = { 'icon-opacity': 0.8 };

const ROUTES_PRINCIPALES = [
  'motorway',
  'trunk',
  'primary',
  'secondary',
  'tertiary',
];
// Les voies de service (parkings, allées) ne sont pas éclairées : de loin,
// leur réseau serré formerait une nappe orange.
const ROUTES_SECONDAIRES = ['minor'];

// --- Textures, dessinées une fois dans un canvas ------------------------------

// Tirage pseudo-aléatoire à graine fixe : mêmes étoiles et mêmes fenêtres à
// chaque ouverture.
const tirage = graine => {
  let etat = graine;
  return () => {
    etat = (etat * 1664525 + 1013904223) % 4294967296;
    return etat / 4294967296;
  };
};

const dessinerToile = (largeur, hauteur, dessin) => {
  const toile = document.createElement('canvas');
  toile.width = largeur;
  toile.height = hauteur;
  const contexte = toile.getContext('2d');
  if (!contexte) return null;
  dessin(contexte);
  return toile;
};

const pixels = toile =>
  toile?.getContext('2d').getImageData(0, 0, toile.width, toile.height);

// Flaque de lumière d'un lampadaire, répétée le long des grandes routes : le
// motif fait deux fois la largeur du trait, d'où un lampadaire toutes les deux
// largeurs de flaque.
const flaqueDeLumiere = () =>
  dessinerToile(64, 32, contexte => {
    const halo = contexte.createRadialGradient(32, 16, 0, 32, 16, 16);
    halo.addColorStop(0, 'rgba(255, 240, 205, 0.95)');
    halo.addColorStop(0.35, 'rgba(255, 200, 115, 0.55)');
    halo.addColorStop(1, 'rgba(255, 165, 60, 0)');
    contexte.fillStyle = halo;
    contexte.fillRect(16, 0, 32, 32);
  });

// Façade la nuit : mur sombre, fenêtres éclairées (teintes chaudes variées)
// ou éteintes. Dessinée en double résolution (affichée deux fois plus
// petite) : des fenêtres de 2 px environ, à l'échelle des bâtiments.
// MapLibre pose le même motif sur les murs et sur les toits : la nuit, les
// toits semés de points lumineux passent pour les lumières de la ville ; le
// jour, une façade texturée donnerait des toits en gaufre (essayé, écarté).
const LUMIERES_FENETRES = ['#ffd27a', '#ffc35c', '#ffe3a8', '#ffb347'];
const CELLULES_FENETRES = 8;
const facadeDeNuit = () =>
  dessinerToile(CELLULES_FENETRES * 8, CELLULES_FENETRES * 8, contexte => {
    const hasard = tirage(7);
    contexte.fillStyle = '#1f273b';
    contexte.fillRect(0, 0, CELLULES_FENETRES * 8, CELLULES_FENETRES * 8);
    for (let ligne = 0; ligne < CELLULES_FENETRES; ligne += 1) {
      for (let colonne = 0; colonne < CELLULES_FENETRES; colonne += 1) {
        const allumee = hasard() < 0.4;
        contexte.fillStyle = allumee
          ? LUMIERES_FENETRES[Math.floor(hasard() * LUMIERES_FENETRES.length)]
          : '#2b3550';
        contexte.fillRect(colonne * 8 + 2, ligne * 8 + 2, 4, 5);
      }
    }
  });

// Ciel étoilé, en motif de 512 px répété derrière la carte.
const TAILLE_ETOILES = 512;
const cielEtoile = () =>
  dessinerToile(TAILLE_ETOILES, TAILLE_ETOILES, contexte => {
    const hasard = tirage(42);
    for (let i = 0; i < 260; i += 1) {
      const x = 3 + hasard() * (TAILLE_ETOILES - 6);
      const y = 3 + hasard() * (TAILLE_ETOILES - 6);
      const eclat = hasard();
      const teinte = hasard();
      let rayon = 0.7;
      if (eclat > 0.97) rayon = 1.6;
      else if (eclat > 0.85) rayon = 1.1;
      let couleur = '255, 255, 255';
      if (teinte < 0.15) couleur = '200, 215, 255';
      else if (teinte > 0.92) couleur = '255, 236, 200';
      contexte.fillStyle = `rgba(${couleur}, ${0.35 + eclat * 0.65})`;
      contexte.beginPath();
      contexte.arc(x, y, rayon, 0, Math.PI * 2);
      contexte.fill();
    }
  });

// --- Largeurs constantes au sol -----------------------------------------------

// Largeur en pixels qui couvre toujours la même largeur au sol : elle double
// à chaque niveau de zoom. En vue lointaine, elle garde au moins `minPx`
// pour rester visible. Renvoie les paliers [zoom, pixels].
const paliersAuSol = (metres, latitude, minPx) => {
  const auZoom15 = metres / metresParPixel(latitude, 15);
  return [
    [11, minPx],
    [15, auZoom15],
    [22, auZoom15 * 128],
  ];
};

const selonZoom = paliers => [
  'interpolate',
  ['exponential', 2],
  ['zoom'],
  ...paliers.flat(),
];

// Même chose, avec deux largeurs selon que la condition est vraie ou non.
const selonZoomEt = (condition, oui, non, facteur = 1) =>
  selonZoom(
    oui.map(([zoom, valeur], i) => [
      zoom,
      ['case', condition, valeur * facteur, non[i][1] * facteur],
    ])
  );

// --- Voile nocturne : couche WebGL à nous -------------------------------------

// Un rectangle plein écran, dessiné juste après le fond de carte : il assombrit
// le sol (relief, routes, eau…) sans toucher au ciel, car il ne passe que là
// où le relief a déjà été dessiné (test de profondeur). Son opacité se règle à
// chaque image sans changer le style.
const SOMMETS_VOILE = `#version 300 es
layout(location = 0) in vec2 a_pos;
void main() {
  gl_Position = vec4(a_pos, 0.9999, 1.0);
}`;
const PIXELS_VOILE = `#version 300 es
precision mediump float;
uniform vec4 u_couleur;
out vec4 fragColor;
void main() {
  fragColor = u_couleur;
}`;

const creerVoile = () => {
  let carte = null;
  let ressources = null;
  let opacite = 0;

  const compiler = gl => {
    const shader = (type, source) => {
      const objet = gl.createShader(type);
      gl.shaderSource(objet, source);
      gl.compileShader(objet);
      return gl.getShaderParameter(objet, gl.COMPILE_STATUS) ? objet : null;
    };
    const sommets = shader(gl.VERTEX_SHADER, SOMMETS_VOILE);
    const pixelsVoile = shader(gl.FRAGMENT_SHADER, PIXELS_VOILE);
    if (!sommets || !pixelsVoile) return null;
    const programme = gl.createProgram();
    gl.attachShader(programme, sommets);
    gl.attachShader(programme, pixelsVoile);
    gl.linkProgram(programme);
    gl.deleteShader(sommets);
    gl.deleteShader(pixelsVoile);
    if (!gl.getProgramParameter(programme, gl.LINK_STATUS)) {
      gl.deleteProgram(programme);
      return null;
    }
    const tableau = gl.createVertexArray();
    gl.bindVertexArray(tableau);
    const tampon = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, tampon);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
      gl.STATIC_DRAW
    );
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    return {
      programme,
      tableau,
      tampon,
      couleur: gl.getUniformLocation(programme, 'u_couleur'),
    };
  };

  return {
    id: ID.voile,
    type: 'custom',
    renderingMode: '2d',
    onAdd(laCarte) {
      carte = laCarte;
    },
    // Ressources créées au premier dessin : MapLibre a alors rangé son propre
    // état WebGL, et il le rétablit après.
    render(gl) {
      if (opacite <= 0) return;
      if (ressources === null) ressources = compiler(gl) ?? false;
      if (!ressources) return;
      gl.useProgram(ressources.programme);
      gl.bindVertexArray(ressources.tableau);
      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.GREATER);
      gl.depthMask(false);
      gl.depthRange(0, 1);
      gl.disable(gl.STENCIL_TEST);
      gl.disable(gl.CULL_FACE);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      const [r, v, b] = COULEUR_VOILE.map(c => (c / 255) * opacite);
      gl.uniform4f(ressources.couleur, r, v, b, opacite);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
    },
    onRemove(_carte, gl) {
      if (!ressources) return;
      gl.deleteProgram(ressources.programme);
      gl.deleteVertexArray(ressources.tableau);
      gl.deleteBuffer(ressources.tampon);
      ressources = null;
    },
    regler(valeur) {
      if (valeur === opacite) return;
      opacite = valeur;
      carte?.triggerRepaint();
    },
  };
};

// --- Installation ---------------------------------------------------------------

// conteneur : élément de la carte (le ciel étoilé est posé dessous).
// couches : couches du fond de carte, avant tout ajout.
// latitude : latitude du trajet (longueur des ombres en pixels).
// idRelief : couche d'ombrage du relief ; opaciteBatiments : opacité de jour
// des bâtiments. onNiveau(niveau) : appelé à chaque image du passage (0 =
// jour, 1 = nuit), pour ce qui se règle ailleurs (le bus).
// Renvoie { basculer(nuit), reglerOpaciteBatiments(opacite), detruire() } ;
// reglerOpaciteBatiments change l'opacité de jour des bâtiments (opaques à
// bord du bus), de jour comme de nuit.
function installerAmbiance(
  carte,
  {
    conteneur,
    couches,
    latitude,
    idRelief,
    opaciteBatiments,
    nuit = false,
    onNiveau = () => {},
  }
) {
  const batiments = couches.find(couche => couche.type === 'fill-extrusion');
  const routes = couches.find(
    couche => couche['source-layer'] === 'transportation' && couche.source
  );
  const textes = couches.filter(couche => couche.type === 'symbol');
  // Le voile et les ombres passent juste sous les bâtiments en 3D. Les
  // lampadaires, eux, sont peints au-dessus du voile : juste après les
  // bâtiments, avec les couches suivantes du fond de carte (un groupe de plus
  // coûterait un dessin du relief à chaque image).
  const sousBatiments = batiments?.id ?? textes[0]?.id;
  const apresBatiments = batiments
    ? couches[couches.indexOf(batiments) + 1]?.id
    : textes[0]?.id;

  const ajouterImage = (id, toile, options) => {
    const image = pixels(toile);
    if (image && !carte.hasImage(id)) carte.addImage(id, image, options);
  };
  ajouterImage(ID.imageLampadaire, flaqueDeLumiere());
  ajouterImage(ID.imageFenetres, facadeDeNuit(), { pixelRatio: 2 });

  if (idRelief && carte.getLayer(idRelief)) {
    for (const [nom, valeur] of Object.entries(RELIEF)) {
      carte.setPaintProperty(idRelief, nom, valeur);
    }
  }

  if (batiments) {
    const commun = {
      source: batiments.source,
      'source-layer': batiments['source-layer'],
      minzoom: batiments.minzoom ?? 0,
      ...(batiments.filter ? { filter: batiments.filter } : {}),
    };
    carte.addLayer(
      {
        id: ID.ombres,
        type: 'fill',
        ...commun,
        paint: {
          'fill-color': '#1d283b',
          'fill-opacity': OPACITE_OMBRES,
          'fill-translate': translationOmbre(
            ombreAuSol({ ...ASTRE, hauteurM: HAUTEUR_OMBRE_M }),
            latitude
          ),
          'fill-translate-anchor': 'map',
        },
      },
      sousBatiments
    );
    // Bâtiments de nuit, mêmes volumes que ceux du jour, avec leur façade
    // éclairée ; les deux couches se relaient en fondu.
    carte.addLayer(
      {
        id: ID.batimentsNuit,
        type: 'fill-extrusion',
        ...commun,
        paint: {
          'fill-extrusion-base': batiments.paint?.['fill-extrusion-base'] ?? 0,
          'fill-extrusion-height':
            batiments.paint?.['fill-extrusion-height'] ?? 0,
          'fill-extrusion-pattern': ID.imageFenetres,
          'fill-extrusion-opacity': 0,
        },
      },
      apresBatiments
    );
  }

  const voile = creerVoile();
  carte.addLayer(voile, sousBatiments);

  if (routes) {
    const commun = {
      type: 'line',
      source: routes.source,
      'source-layer': 'transportation',
      layout: { 'line-cap': 'round', 'line-join': 'round' },
    };
    const horsTunnels = [
      [
        'match',
        ['geometry-type'],
        ['LineString', 'MultiLineString'],
        true,
        false,
      ],
      ['!=', ['get', 'brunnel'], 'tunnel'],
    ];
    const principale = [
      'match',
      ['get', 'class'],
      ROUTES_PRINCIPALES,
      true,
      false,
    ];
    // Lueur orangée des rues, floue sur plus de la moitié de sa largeur :
    // large sur les grands axes ; plus étroite et deux fois plus faible dans
    // les petites rues, dont le réseau dense formerait de loin une nappe.
    const lueurPrincipale = paliersAuSol(20, latitude, 2);
    const lueurSecondaire = paliersAuSol(10, latitude, 1);
    carte.addLayer(
      {
        ...commun,
        id: ID.lueur,
        filter: [
          'all',
          ...horsTunnels,
          [
            'match',
            ['get', 'class'],
            [...ROUTES_PRINCIPALES, ...ROUTES_SECONDAIRES],
            true,
            false,
          ],
        ],
        paint: {
          'line-color': [
            'case',
            principale,
            '#ffb24f',
            'rgba(255, 178, 79, 0.5)',
          ],
          'line-width': selonZoomEt(
            principale,
            lueurPrincipale,
            lueurSecondaire
          ),
          'line-blur': selonZoomEt(
            principale,
            lueurPrincipale,
            lueurSecondaire,
            0.6
          ),
          'line-opacity': 0,
          'line-opacity-transition': IMMEDIAT,
        },
      },
      apresBatiments
    );
    carte.addLayer(
      {
        ...commun,
        id: ID.lampadaires,
        filter: ['all', ...horsTunnels, principale],
        paint: {
          'line-pattern': ID.imageLampadaire,
          'line-width': selonZoom(paliersAuSol(12, latitude, 2)),
          'line-opacity': 0,
          'line-opacity-transition': IMMEDIAT,
        },
      },
      apresBatiments
    );
  }

  carte.setSky({
    ...CIEL_FIXE,
  });
  carte.setLight({
    anchor: 'map',
    position: [1.5, ASTRE.azimut, ASTRE.polaire],
    'color-transition': IMMEDIAT,
    'intensity-transition': IMMEDIAT,
  });

  // --- Ciel étoilé, sous la carte, et brume lointaine, sur la carte ----------

  const etoiles = document.createElement('div');
  etoiles.setAttribute('aria-hidden', 'true');
  const toileEtoiles = cielEtoile();
  Object.assign(etoiles.style, {
    position: 'absolute',
    inset: '0',
    pointerEvents: 'none',
    opacity: '0',
    backgroundColor: '#040a1d',
    backgroundImage: toileEtoiles ? `url(${toileEtoiles.toDataURL()})` : 'none',
    backgroundSize: `${TAILLE_ETOILES}px ${TAILLE_ETOILES}px`,
  });
  conteneur.insertBefore(etoiles, conteneur.firstChild);

  // Posée juste au-dessus de la carte, sous les pastilles des arrêts.
  const brume = document.createElement('div');
  brume.setAttribute('aria-hidden', 'true');
  Object.assign(brume.style, {
    position: 'absolute',
    left: '0',
    top: '0',
    width: '100%',
    height: '45%',
    pointerEvents: 'none',
  });
  carte.getCanvas().after(brume);

  let niveau = nuit ? 1 : 0;

  const placerEtoiles = () => {
    // La brume dépend de l'inclinaison, de jour comme de nuit.
    brume.style.opacity = forceBrume(carte.getPitch()).toFixed(3);
    if (niveau <= 0) return;
    // Les étoiles tournent avec la caméra : un tour de cap les fait défiler
    // d'autant d'écrans que le champ de vision tient dans 360°.
    const largeur = conteneur.clientWidth || 1;
    const hauteur = conteneur.clientHeight || 1;
    const champVertical = carte.getVerticalFieldOfView();
    const champHorizontal =
      (2 *
        Math.atan(
          Math.tan((champVertical * Math.PI) / 360) * (largeur / hauteur)
        ) *
        180) /
      Math.PI;
    const x = (-carte.getBearing() * largeur) / champHorizontal;
    const y = ((carte.getPitch() - 60) * hauteur) / champVertical;
    etoiles.style.backgroundPosition = `${x.toFixed(1)}px ${y.toFixed(1)}px`;
  };
  carte.on('move', placerEtoiles);

  // Dégradé de la brume : dense en haut, nulle aux deux cinquièmes de l'écran.
  const peindreBrume = couleur => {
    const valeurs = lireCouleur(couleur);
    if (!valeurs) return;
    const [r, v, b, a] = valeurs;
    const teinte = part =>
      `rgba(${Math.round(r)}, ${Math.round(v)}, ${Math.round(b)}, ${(
        a * part
      ).toFixed(3)})`;
    brume.style.background = `linear-gradient(to bottom, ${teinte(1)} 0%, ${teinte(
      0.55
    )} 22%, ${teinte(0.2)} 50%, ${teinte(0)} 100%)`;
  };

  // --- Ce qui change à chaque image du passage ------------------------------

  let allumage = null;
  const appliquer = () => {
    const ambiance = ambianceA(niveau);
    const { lumiere, ciel } = ambiance;
    carte.setLight(
      { color: lumiere.couleur, intensity: lumiere.intensite },
      SANS_CONTROLE
    );
    carte.setSky(
      {
        ...CIEL_FIXE,
        'sky-color': ciel.zenith,
        'horizon-color': ciel.horizon,
        'fog-color': ciel.brouillard,
      },
      SANS_CONTROLE
    );
    voile.regler(ambiance.voile);
    onNiveau(niveau);
    etoiles.style.opacity = ambiance.etoiles.toFixed(3);
    peindreBrume(ambiance.brume);
    placerEtoiles();

    // Lampadaires : allumés ou éteints d'un coup, une seule modification du
    // style par passage.
    const allumes = niveau >= SEUIL_ALLUMAGE;
    if (allumes !== allumage) {
      allumage = allumes;
      for (const [id, opacite] of [
        [ID.lueur, OPACITE_LUEUR],
        [ID.lampadaires, OPACITE_LAMPADAIRES],
      ]) {
        if (carte.getLayer(id)) {
          carte.setPaintProperty(id, 'line-opacity', allumes ? opacite : 0);
        }
      }
    }
  };

  // Bâtiments (jour ou nuit), textes et icônes : changés une fois, MapLibre
  // fait la transition. Pour chaque couche de textes : ce qui change la nuit,
  // et la valeur d'origine, rendue le jour.
  const reglagesTextes = textes.map(couche => {
    const deNuit = {
      ...(couche.paint?.['text-color'] === undefined ? {} : TEXTES_NUIT),
      ...(couche.layout?.['icon-image'] === undefined ? {} : ICONES_NUIT),
    };
    const deJour = Object.fromEntries(
      Object.keys(deNuit).map(nom => [nom, couche.paint?.[nom] ?? null])
    );
    return { id: couche.id, deNuit, deJour };
  });
  // Opacité de jour des bâtiments (voir reglerOpaciteBatiments) et ambiance
  // demandée en dernier : jour ou nuit.
  let opaciteJour = opaciteBatiments;
  let nuitDemandee = nuit;
  const peindreBatiments = transition => {
    if (!batiments) return;
    for (const [id, facteur] of [
      [batiments.id, nuitDemandee ? 0 : 1],
      [ID.batimentsNuit, nuitDemandee ? 1 : 0],
    ]) {
      carte.setPaintProperty(
        id,
        'fill-extrusion-opacity-transition',
        transition
      );
      carte.setPaintProperty(
        id,
        'fill-extrusion-opacity',
        multiplierOpacite(opaciteJour, facteur)
      );
    }
  };
  const changerStyle = (versNuit, transition) => {
    nuitDemandee = versNuit;
    for (const { id, deNuit, deJour } of reglagesTextes) {
      for (const nom of Object.keys(deNuit)) {
        carte.setPaintProperty(id, `${nom}-transition`, transition);
        carte.setPaintProperty(id, nom, versNuit ? deNuit[nom] : deJour[nom]);
      }
    }
    peindreBatiments(transition);
  };
  const reglerOpaciteBatiments = opacite => {
    if (opacite === opaciteJour) return;
    opaciteJour = opacite;
    peindreBatiments(IMMEDIAT);
  };

  changerStyle(nuit, IMMEDIAT);
  appliquer();

  let image = 0;
  const basculer = versNuit => {
    const cible = versNuit ? 1 : 0;
    cancelAnimationFrame(image);
    // Sans effet si le style est déjà celui demandé (passage interrompu
    // avant sa première image, par exemple).
    changerStyle(versNuit, PROGRESSIF);
    if (niveau === cible) return;
    const depart = niveau;
    const debut = performance.now();
    const etape = maintenant => {
      const part = Math.min(
        Math.max((maintenant - debut) / DUREE_BASCULE_MS, 0),
        1
      );
      niveau = depart + (cible - depart) * lisser(part);
      appliquer();
      if (part < 1) image = requestAnimationFrame(etape);
    };
    image = requestAnimationFrame(etape);
  };

  const detruire = () => {
    cancelAnimationFrame(image);
    carte.off('move', placerEtoiles);
    etoiles.remove();
    brume.remove();
  };

  return { basculer, reglerOpaciteBatiments, detruire };
}

// =============================================================================
// Bus 3D (couche WebGL)
// (d'après components/etudeLigne/busCarte3d.js)
// =============================================================================

// Bus en 3D qui suit le tracé pendant le survol : une couche WebGL à nous,
// posée sur le relief et inclinée selon la pente. Le déplacer ne change pas
// le style de la carte : le relief n'est pas repeint. La nuit, ses phares, ses
// feux arrière et l'intérieur s'allument, et deux faisceaux éclairent la
// chaussée devant lui.

// 2,5 fois sa taille réelle : à hauteur de survol, un bus de 12 m ne ferait
// qu'une trentaine de pixels. À bord (vue du chauffeur), la caméra est dans le
// bus : sa carrosserie n'est plus dessinée, et seuls ses phares, à leur
// taille réelle, éclairent la route la nuit.
const ECHELLE = 2.5;
const ECHELLE_BORD = 1;

const SOMMETS_CORPS = `#version 300 es
layout(location = 0) in vec3 a_pos;
layout(location = 1) in vec3 a_normale;
layout(location = 2) in vec3 a_couleur;
layout(location = 3) in vec3 a_couleur_nuit;
layout(location = 4) in float a_emission;
uniform mat4 u_matrice;
uniform vec3 u_lumiere;
uniform vec3 u_teinte;
uniform float u_nuit;
out vec3 v_couleur;
void main() {
  float diffus = max(dot(a_normale, u_lumiere), 0.0);
  vec3 eclaire = a_couleur * (0.5 + 0.6 * diffus) * u_teinte * (1.0 - 0.65 * u_nuit);
  v_couleur = mix(eclaire, a_couleur_nuit, u_nuit * a_emission);
  gl_Position = u_matrice * vec4(a_pos, 1.0);
}`;

const PIXELS_CORPS = `#version 300 es
precision mediump float;
in vec3 v_couleur;
out vec4 fragColor;
void main() {
  fragColor = vec4(v_couleur, 1.0);
}`;

const SOMMETS_FAISCEAU = `#version 300 es
layout(location = 0) in vec3 a_pos;
layout(location = 1) in float a_force;
uniform mat4 u_matrice;
out float v_force;
void main() {
  v_force = a_force;
  gl_Position = u_matrice * vec4(a_pos, 1.0);
}`;

// Lumière ajoutée à ce qui est déjà dessiné (alpha nul : addition pure).
const PIXELS_FAISCEAU = `#version 300 es
precision mediump float;
in float v_force;
uniform float u_intensite;
out vec4 fragColor;
void main() {
  fragColor = vec4(vec3(1.0, 0.92, 0.72) * v_force * u_intensite, 0.0);
}`;

const programme = (gl, sourceSommets, sourcePixels) => {
  const shader = (type, source) => {
    const objet = gl.createShader(type);
    gl.shaderSource(objet, source);
    gl.compileShader(objet);
    return gl.getShaderParameter(objet, gl.COMPILE_STATUS) ? objet : null;
  };
  const sommets = shader(gl.VERTEX_SHADER, sourceSommets);
  const pixels = shader(gl.FRAGMENT_SHADER, sourcePixels);
  if (!sommets || !pixels) return null;
  const resultat = gl.createProgram();
  gl.attachShader(resultat, sommets);
  gl.attachShader(resultat, pixels);
  gl.linkProgram(resultat);
  gl.deleteShader(sommets);
  gl.deleteShader(pixels);
  if (!gl.getProgramParameter(resultat, gl.LINK_STATUS)) {
    gl.deleteProgram(resultat);
    return null;
  }
  return resultat;
};

// Tableau de sommets : `attributs` liste la taille de chaque attribut, dans
// l'ordre de leurs emplacements.
const tableau = (gl, donnees, attributs) => {
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  const tampon = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, tampon);
  gl.bufferData(gl.ARRAY_BUFFER, donnees, gl.STATIC_DRAW);
  const pas = attributs.reduce((somme, taille) => somme + taille, 0) * 4;
  let decalage = 0;
  attributs.forEach((taille, emplacement) => {
    gl.enableVertexAttribArray(emplacement);
    gl.vertexAttribPointer(emplacement, taille, gl.FLOAT, false, pas, decalage);
    decalage += taille * 4;
  });
  return { vao, tampon, nombre: donnees.length / (pas / 4) };
};

// maplibre : module maplibre-gl (voir chargerMapLibre) ; couleur : couleur de
// l'étude (celle du tracé).
// Renvoie la couche à ajouter à la carte, avec placer([lng, lat], cap),
// regler(niveau de nuit, de 0 à 1) et aBord(vrai ou faux).
function creerBus({ MercatorCoordinate }, { couleur }) {
  let carte = null;
  let ressources = null;
  let position = null;
  let cap = 0;
  let nuit = 0;
  let bord = false;

  const preparer = gl => {
    const corps = programme(gl, SOMMETS_CORPS, PIXELS_CORPS);
    const faisceau = programme(gl, SOMMETS_FAISCEAU, PIXELS_FAISCEAU);
    if (!corps || !faisceau) return false;
    return {
      corps,
      faisceau,
      sommetsCorps: tableau(gl, geometrieBus(couleur), [3, 3, 3, 3, 1]),
      sommetsFaisceau: tableau(gl, faisceauxBus(), [3, 1]),
      uniformes: {
        matrice: gl.getUniformLocation(corps, 'u_matrice'),
        lumiere: gl.getUniformLocation(corps, 'u_lumiere'),
        teinte: gl.getUniformLocation(corps, 'u_teinte'),
        nuit: gl.getUniformLocation(corps, 'u_nuit'),
        matriceFaisceau: gl.getUniformLocation(faisceau, 'u_matrice'),
        intensite: gl.getUniformLocation(faisceau, 'u_intensite'),
      },
    };
  };

  // Altitude du sol (relief exagéré compris) à une distance donnée devant
  // le bus, en mètres (négative : derrière).
  const solA = distanceM => {
    const t = (cap * Math.PI) / 180;
    const [lng, lat] = position;
    const nord = (distanceM * Math.cos(t)) / 111320;
    const est =
      (distanceM * Math.sin(t)) / (111320 * Math.cos((lat * Math.PI) / 180));
    return carte.queryTerrainElevation([lng + est, lat + nord]) ?? 0;
  };

  return {
    id: 'bus',
    type: 'custom',
    renderingMode: '3d',
    onAdd(laCarte) {
      carte = laCarte;
    },
    // Ressources créées au premier dessin : MapLibre a alors rangé son propre
    // état WebGL, et il le rétablit après.
    render(gl, options) {
      if (!position || !carte) return;
      // À bord, de jour, il n'y a rien à dessiner.
      if (bord && nuit <= 0.01) return;
      if (ressources === null) ressources = preparer(gl);
      if (!ressources) return;

      const echelle = bord ? ECHELLE_BORD : ECHELLE;
      const demi = (LONGUEUR_BUS_M * echelle) / 2;
      const altitude = solA(0);
      const origine = MercatorCoordinate.fromLngLat(position, altitude);
      const modele = matriceBus({
        x: origine.x,
        y: origine.y,
        z: origine.z,
        cap,
        pente: penteEntre(solA(-demi), solA(demi), demi * 2),
        metre: origine.meterInMercatorCoordinateUnits() * echelle,
      });
      const matrice = new Float32Array(
        multiplierMatrices(options.defaultProjectionData.mainMatrix, modele)
      );
      const ambiance = ambianceA(nuit);
      const [r, v, b] = lireCouleur(ambiance.lumiere.couleur);
      const { uniformes } = ressources;

      gl.disable(gl.CULL_FACE);
      gl.disable(gl.STENCIL_TEST);
      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LEQUAL);

      if (!bord) {
        gl.depthMask(true);
        gl.disable(gl.BLEND);
        gl.useProgram(ressources.corps);
        gl.uniformMatrix4fv(uniformes.matrice, false, matrice);
        gl.uniform3fv(uniformes.lumiere, lumiereDansLeBus(ASTRE, cap));
        gl.uniform3f(uniformes.teinte, r / 255, v / 255, b / 255);
        gl.uniform1f(uniformes.nuit, nuit);
        gl.bindVertexArray(ressources.sommetsCorps.vao);
        gl.drawArrays(gl.TRIANGLES, 0, ressources.sommetsCorps.nombre);
      }

      if (nuit > 0.01) {
        gl.depthMask(false);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        gl.useProgram(ressources.faisceau);
        gl.uniformMatrix4fv(uniformes.matriceFaisceau, false, matrice);
        gl.uniform1f(uniformes.intensite, 0.6 * nuit);
        gl.bindVertexArray(ressources.sommetsFaisceau.vao);
        gl.drawArrays(gl.TRIANGLES, 0, ressources.sommetsFaisceau.nombre);
      }
    },
    onRemove(_carte, gl) {
      if (!ressources) return;
      gl.deleteProgram(ressources.corps);
      gl.deleteProgram(ressources.faisceau);
      for (const { vao, tampon } of [
        ressources.sommetsCorps,
        ressources.sommetsFaisceau,
      ]) {
        gl.deleteVertexArray(vao);
        gl.deleteBuffer(tampon);
      }
      ressources = null;
    },
    placer(lngLat, nouveauCap) {
      position = lngLat;
      cap = nouveauCap;
      carte?.triggerRepaint();
    },
    regler(niveau) {
      if (niveau === nuit) return;
      nuit = niveau;
      carte?.triggerRepaint();
    },
    // Vue à bord : carrosserie cachée, phares à taille réelle.
    aBord(actif) {
      if (Boolean(actif) === bord) return;
      bord = Boolean(actif);
      carte?.triggerRepaint();
    },
  };
}

// =============================================================================
// Carte 3D (MapLibre) : tracé, arrêts, lieux, survol, vue à bord
// (d'après components/etudeLigne/carte3d.js)
// =============================================================================

// Carte 3D d'un scénario (MapLibre GL JS, téléchargé à l'ouverture de la vue
// 3D par chargerMapLibre). Toutes les coordonnées sont ici en
// [longitude, latitude].

const INCLINAISON = 60;
// À 60°, l'horizon reste au-dessus de l'écran. En inclinant davantage la
// caméra (clic droit ou deux doigts), on fait entrer l'horizon, le ciel et,
// la nuit, les étoiles dans l'image, à partir d'environ 72°. Le survol reste
// à 60° : à 74°, la carte charge le paysage jusqu'à l'horizon et le survol
// tombe sous 20 images par seconde sur un portable (mesuré, Intel UHD 630).
const INCLINAISON_MAX = 80;
// Angle de vue vertical de la caméra : valeur par défaut de MapLibre, dont le
// cadrage de la vue d'ensemble a besoin.
const CHAMP_CAMERA = 36.87;
// Relief légèrement accentué pour que les collines se lisent bien.
const EXAGERATION_RELIEF = 1.5;
const OPACITE_BATIMENTS = [
  'interpolate',
  ['linear'],
  ['zoom'],
  14,
  0.25,
  16,
  0.7,
];
// Zoom le plus fort de la vue d'ensemble, atteint par les lignes courtes :
// 16,6 au lieu de 16, soit la caméra un tiers plus près.
const ZOOM_MAX_ENSEMBLE = 16.6;
// Temps que met la caméra à s'aligner sur une nouvelle direction (virages doux).
const LISSAGE_CAP_S = 0.8;
// Le bus s'oriente sur les 20 m qui suivent, en un quart de seconde.
const AVANCE_CAP_BUS_KM = 0.02;
const LISSAGE_CAP_BUS_S = 0.25;
const DELAI_CHARGEMENT_MS = 25000;
const DUREE_APPROCHE_MS = 1800;
// Un arrêt apparaît quand la caméra arrive à moins d'un mètre de lui.
const TOLERANCE_ARRET_KM = 0.001;
// Durée d'affichage du nom d'un arrêt atteint, fondus compris.
const DUREE_ETIQUETTE_MS = 3200;
// Boutons « Arrêt précédent » et « Arrêt suivant » : deux arrêts à moins de
// 10 m l'un de l'autre comptent pour un. Juste après un arrêt (moins d'une
// seconde et demie de survol), « précédent » ramène à l'arrêt d'avant, comme
// sur un lecteur de musique ; plus loin, à l'arrêt qu'on vient de passer.
const ECART_ARRETS_KM = 0.01;
const RECUL_PRECEDENT_S = 1.5;
const TAILLE_LIEU = 36;
const ICONE_LIEU = 22;
// Lieux listés dans une bulle : au-delà, « et N autres ».
const LIEUX_MAX_BULLE = 6;
// Empilement des marqueurs : les lieux sous les arrêts, l'arrêt dont le nom
// est affiché au-dessus des autres. Les bulles (z-10) passent devant tout.
const Z_LIEU = '0';
const Z_ARRET = '1';
const Z_ARRET_NOMME = '2';

// --- Vue à bord : aux yeux du chauffeur -----------------------------------------
// Vitesse de croisière à bord : 50 km/h. Le survol file à quelque 300 km/h,
// ce qui serait illisible à hauteur de rue. Le bus ralentit sur les 60 m qui
// précèdent un arrêt, y marque une halte d'une seconde et demie, puis repart
// doucement (voir facteurVitesse).
const VITESSE_BORD_KM_S = 50 / 3600;
const DUREE_HALTE_MS = 1500;
// Direction suivie à bord : mesurée sur les 30 m qui suivent, lissée sur
// 0,4 s, pour prendre les virages sans à-coups.
const AVANCE_CAP_BORD_KM = 0.03;
const LISSAGE_CAP_BORD_S = 0.4;
// Les phares du bus éclairent la route juste devant le chauffeur : le bus
// (invisible à bord) est placé 4,5 m derrière ses yeux.
const RECUL_BUS_BORD_KM = 0.0045;
// À hauteur des yeux, la caméra est bien plus près du sol que ne le permet
// le survol (zoom 18 au plus).
const ZOOM_MAX_BORD = 24;
// Relief à sa vraie hauteur à bord : exagéré, une rue en pente ressemblerait
// à une piste de ski. Bâtiments opaques : de près, la transparence du survol
// les ferait paraître en verre.
const EXAGERATION_BORD = 1;
const OPACITE_BATIMENTS_BORD = 1;
// Commandes de la carte coupées à bord : la caméra suit le bus.
const COMMANDES_CARTE = [
  'dragPan',
  'dragRotate',
  'scrollZoom',
  'boxZoom',
  'doubleClickZoom',
  'touchZoomRotate',
  'touchPitch',
  'keyboard',
];
// Écart d'altitude du sol (relief chargé entre-temps) qui fait recaler une
// caméra à l'arrêt.
const ECART_SOL_RECALAGE_M = 0.3;
// Finesse de l'image à bord : un pixel de carte par pixel d'écran.
const PIXELS_BORD = 1;
// Chaussée à sa vraie largeur, dessinée à bord seulement : le fond de carte
// trace les routes d'une largeur fixe à l'écran, qui fait un trait fin vu du
// siège. Largeur selon la classe de la route (OpenMapTiles), en mètres ;
// asphalte, ou terre rouge (latérite) pour les routes non revêtues.
const ID_CHAUSSEE = 'chaussee-bord';
const ID_GUIDE = 'guide-chauffeur';
const ID_GUIDE_BORDURE = 'guide-chauffeur-bordure';
const LARGEUR_CHAUSSEE_M = [
  'match',
  ['get', 'class'],
  'motorway', 14,
  'trunk', 12,
  'primary', 10,
  'secondary', 9,
  'tertiary', 8,
  'minor', 6,
  'service', 4,
  'track', 3,
  0,
];
const CLASSES_CHAUSSEE = ['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'minor', 'service', 'track'];
const COULEUR_ASPHALTE = '#4b4f55';
const COULEUR_TERRE = '#a8603c';
// Pixels par mètre au zoom z, à la latitude donnée (carte de 512 pixels au
// zoom 0). Entre deux zooms, une interpolation de base 2 garde la largeur
// exacte en mètres.
const pixelsParMetre = (zoom, latitude) =>
  (512 * 2 ** zoom) / (40075016.686 * Math.cos((latitude * Math.PI) / 180));
const largeurAuSol = (latitude, metres) => [
  'interpolate',
  ['exponential', 2],
  ['zoom'],
  10,
  ['*', metres, pixelsParMetre(10, latitude)],
  24,
  ['*', metres, pixelsParMetre(24, latitude)],
];

// Le tracé est fait de petits morceaux (voir morcelerTrace). Pendant le
// survol, ceux que la caméra n'a pas encore atteints portent l'état « cache ».
// Changer l'état d'un morceau ne redessine que le tracé, alors qu'un
// changement de style ferait redessiner toute la carte en relief à chaque
// image (survol deux à trois fois moins fluide, mesuré).
// Le retour est en tirets : ses morceaux qui tombent entre deux tirets
// (propriétés trou0 à trou5, voir trousDesTirets) ne sont jamais montrés. La
// taille des tirets suit le zoom des tuiles : niveau 0 (tiret de 12 m) à
// partir du zoom 17, un niveau de plus (tirets deux fois plus longs) à chaque
// zoom en moins. À l'écran, un tiret garde ainsi à peu près la même longueur
// (une vingtaine de pixels), de près comme en vue d'ensemble.
const ZOOM_TIRETS_FINS = 17;
const visibleAuNiveau = niveau => [
  'case',
  ['boolean', ['feature-state', 'cache'], false],
  0,
  ['boolean', ['get', `trou${niveau}`], false],
  0,
  1,
];
const OPACITE_MORCEAU = [
  'step',
  ['zoom'],
  visibleAuNiveau(NIVEAUX_TIRETS - 1),
  ...Array.from({ length: NIVEAUX_TIRETS - 1 }, (_, i) => {
    const niveau = NIVEAUX_TIRETS - 2 - i;
    return [ZOOM_TIRETS_FINS - niveau, visibleAuNiveau(niveau)];
  }).flat(),
];

// Animations des arrêts, des lieux et du nom. Si la personne a demandé moins
// de mouvement dans les réglages de son appareil, elles se limitent à des
// fondus.
const ANIMATIONS = {
  normales: {
    apparition: [
      { opacity: 0, transform: 'scale(0.3)' },
      { opacity: 1, transform: 'scale(1.25)', offset: 0.6 },
      { opacity: 1, transform: 'scale(1)' },
    ],
    disparition: [
      { opacity: 1, transform: 'scale(1)' },
      { opacity: 0, transform: 'scale(0.6)' },
    ],
    // Un lieu déjà visible que dessert aussi l'arrêt atteint.
    ressortir: [
      { transform: 'scale(1)' },
      { transform: 'scale(1.4)', offset: 0.35 },
      { transform: 'scale(1)' },
    ],
    etiquette: [
      { opacity: 0, transform: 'translateY(6px)' },
      { opacity: 1, transform: 'translateY(0)', offset: 0.08 },
      { opacity: 1, transform: 'translateY(0)', offset: 0.88 },
      { opacity: 0, transform: 'translateY(-4px)' },
    ],
  },
  reduites: {
    apparition: [{ opacity: 0 }, { opacity: 1 }],
    disparition: [{ opacity: 1 }, { opacity: 0 }],
    ressortir: [{ opacity: 1 }, { opacity: 0.4, offset: 0.35 }, { opacity: 1 }],
    etiquette: [
      { opacity: 0 },
      { opacity: 1, offset: 0.08 },
      { opacity: 1, offset: 0.88 },
      { opacity: 0 },
    ],
  },
};

const mouvementReduit = () =>
  window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

// Lance une animation si le navigateur sait le faire ; sinon l'état final
// s'affiche directement.
const animer = (element, images, options) =>
  typeof element.animate === 'function'
    ? element.animate(images, options)
    : null;

// Lieux desservis par un arrêt, comptés par cible, dans l'ordre des cibles.
const ORDRE_CIBLES = Object.keys(CIBLES_VISUEL);
const rangCible = code => {
  const rang = ORDRE_CIBLES.indexOf(code);
  return rang < 0 ? ORDRE_CIBLES.length : rang;
};
const comptesParCible = lieuxPlaces => {
  const comptes = new Map();
  lieuxPlaces.forEach(({ lieu }) =>
    comptes.set(lieu.codeCible, (comptes.get(lieu.codeCible) || 0) + 1)
  );
  return [...comptes]
    .sort(([a], [b]) => rangCible(a) - rangCible(b))
    .map(([codeCible, nombre]) => ({ codeCible, nombre }));
};

// Nom d'un arrêt, posé au-dessus de sa pastille, et sous lui les lieux qu'il
// dessert, comptés par cible (pictogramme et nombre). Fond blanc dans les deux
// thèmes (theme-fixed), textes bruts (aucun HTML venu des données). Il laisse
// passer les clics vers la carte.
const creerEtiquette = (texte, puces = []) => {
  const racine = document.createElement('span');
  racine.className =
    'theme-fixed pointer-events-none absolute bottom-full left-1/2 mb-2 -translate-x-1/2';
  racine.setAttribute('aria-hidden', 'true');
  const bulle = document.createElement('span');
  bulle.className =
    'relative block w-max max-w-[14rem] rounded-md bg-white px-2.5 py-1 text-center text-sm font-semibold leading-snug text-gray-900 shadow-md';
  bulle.textContent = texte;
  if (puces.length > 0) {
    const ligne = document.createElement('span');
    ligne.className =
      'mt-1 flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1 text-base font-semibold text-gray-700';
    puces.forEach(({ codeCible, nombre }) => {
      const puce = document.createElement('span');
      puce.className = 'inline-flex items-center gap-1';
      // HTML fixe : couleur et pictogramme de la cible.
      puce.innerHTML = htmlPuceCible(codeCible, 24);
      const compte = document.createElement('span');
      compte.textContent = String(nombre);
      puce.append(compte);
      ligne.append(puce);
    });
    bulle.append(ligne);
  }
  const pointe = document.createElement('span');
  pointe.className =
    'absolute left-1/2 top-full h-2 w-2 -translate-x-1/2 -translate-y-1 rotate-45 bg-white';
  bulle.append(pointe);
  racine.append(bulle);
  return { racine, bulle };
};

// maplibre : module maplibre-gl (voir chargerMapLibre).
// arrets : [{ ordre, nom, retour, coordonnees }], dans l'ordre du trajet.
// lieux : [{ nom, codeCible, coordonnees }] des cibles de l'étude, ou null tant
// qu'ils ne sont pas connus (definirLieux les donne ensuite). rayonM : rayon
// de desserte de l'étude (un lieu à moins de rayonM d'un arrêt est desservi).
// textes : { arretNumero(n), arretSansNom, sensRetour, cible(code),
// lieuxArret(nombre, rayon), aucunLieu(rayon), etAutres(nombre), desserviPar,
// controles } (libellés traduits).
// nuit : la carte s'ouvre de nuit.
// Rappels : onPret(), onErreur('nonSupporte' | 'chargement'),
// onEtatSurvol('arret' | 'vol' | 'pause'), onProgression(part de 0 à 1),
// onVoisins({ precedent, suivant }) quand un arrêt précédent ou suivant
// apparaît ou disparaît, onArretAtteint(arret, lieux) quand le survol atteint
// un arrêt (lieux : [{ nom, codeCible }] qu'il dessert), onGuidage({ arret,
// distanceM }) jusqu'au prochain arrêt ou à la fin du trajet, onPointDeVue(point de
// vue) quand la carte quitte d'elle-même une vue à bord (vue d'ensemble).
// Renvoie { survoler, pause, vueEnsemble, allerA, arretPrecedent,
// arretSuivant, definirLieux, changerAmbiance, changerPointDeVue, detruire,
// reperes }, ou null si la carte n'a pas pu être créée (onErreur est alors
// déjà appelé). changerPointDeVue('survol' | 'chauffeur') : caméra au-dessus
// du trajet, ou à bord du bus, aux yeux du chauffeur.
// reperes : { longueurKm, finAller, arrets: [{ part, retour }] }, pour la
// barre du survol (parts de 0 à 1).
function creerCarte3D(maplibre, {
  conteneur,
  configuration,
  coordonnees = [],
  // Dernier point de l'aller quand le retour diffère : la suite du tracé est
  // peinte dans la couleur du retour (plus foncée), en tirets. null : une
  // seule couleur, trait plein.
  indiceFinAller = null,
  arrets = [],
  lieux = null,
  rayonM = 400,
  couleur,
  textes,
  nuit = false,
  onPret,
  onErreur,
  onEtatSurvol = () => {},
  onProgression = () => {},
  onVoisins = () => {},
  onArretAtteint = () => {},
  onGuidage = () => {},
  onPointDeVue = () => {},
  lireVitesse = () => 1,
}) {
  const { GPUInitializationError, Map: CarteMapLibre, Marker, NavigationControl, Popup } = maplibre;
  const teinte = couleurSure(couleur);
  const teinteRetour = couleurRetour(couleur);
  const aCadrer = [...coordonnees, ...arrets.map(arret => arret.coordonnees)];
  if (aCadrer.length === 0) {
    const [[ouest, sud], [est, nord]] = configuration.bounds;
    aCadrer.push([ouest, sud], [ouest, nord], [est, sud], [est, nord]);
  }
  // Vue d'ensemble : le trajet ou la commune, nord en haut, caméra inclinée.
  // Recalculée à chaque demande, car la taille de l'écran peut changer
  // (téléphone tourné, fenêtre redimensionnée).
  const cadrer = () =>
    cadrageIncline(aCadrer, {
      largeur: conteneur.clientWidth,
      hauteur: conteneur.clientHeight,
      marge: Math.max(
        40,
        Math.min(conteneur.clientWidth, conteneur.clientHeight) * 0.1
      ),
      inclinaison: INCLINAISON,
      champ: CHAMP_CAMERA,
      zoomMax: ZOOM_MAX_ENSEMBLE,
    });

  const cadreInitial = cadrer() || { center: configuration.center, zoom: 12 };
  // Au-delà de 2, les écrans très denses des téléphones peinent en 3D.
  const PIXELS_SURVOL = Math.min(window.devicePixelRatio || 1, 2);

  let carte;
  try {
    carte = new CarteMapLibre({
      container: conteneur,
      style: configuration.styleUrl,
      ...cadreInitial,
      pitch: INCLINAISON,
      maxPitch: INCLINAISON_MAX,
      // Distance de la caméra : ni dans les bâtiments, ni trop loin du trajet.
      minZoom: zoomMinimal(cadreInitial.zoom),
      maxZoom: ZOOM_MAX_CAMERA,
      pixelRatio: PIXELS_SURVOL,
      attributionControl: { compact: true },
      locale: textes.controles,
    });
  } catch (erreur) {
    onErreur(
      erreur instanceof GPUInitializationError ? 'nonSupporte' : 'chargement'
    );
    return null;
  }

  const parcours = preparerParcours(coordonnees);
  const { dureeS, zoom: zoomVol } = reglagesSurvol(parcours.longueurKm);
  const vitesseKmS = parcours.longueurKm / dureeS;
  const morceaux = morcelerTrace(coordonnees);
  // Morceaux du retour : ceux qui commencent après la fin de l'aller. Leurs
  // tirets partent du premier d'entre eux.
  const kmFinAller = indiceFinAller === null ? Infinity : parcours.cumulKm[indiceFinAller] ?? Infinity;
  const debutRetour = morceaux.findIndex(morceau => morceau.debutKm >= kmFinAller - 1e-9);
  const trous = trousDesTirets(
    morceaux.length,
    debutRetour < 0 ? null : debutRetour,
    morceaux.length > 0 ? parcours.longueurKm / morceaux.length : 0
  );
  const proprietesMorceau = indice => {
    if (debutRetour < 0 || indice < debutRetour) return { retour: false };
    const proprietes = { retour: true };
    for (let niveau = 0; niveau < NIVEAUX_TIRETS; niveau += 1) {
      proprietes[`trou${niveau}`] = (trous[indice] & (1 << niveau)) !== 0;
    }
    return proprietes;
  };
  // Un morceau apparaît quand la caméra passe en son milieu.
  const seuils = morceaux.map(morceau => (morceau.debutKm + morceau.finKm) / 2);
  const aTrace = morceaux.length > 0;
  // Positions des arrêts le long du trajet : elles ne reculent jamais.
  const kmsArrets = kmDesArrets(
    coordonnees,
    arrets.map(arret => arret.coordonnees)
  );
  const {
    apparition,
    disparition,
    ressortir,
    etiquette: imagesEtiquette,
  } = ANIMATIONS[mouvementReduit() ? 'reduites' : 'normales'];

  let etat = 'arret';
  let km = 0;
  let cap = 0;
  let image = 0;

  // Point de vue : survol, ou à bord (aux yeux du chauffeur).
  let pointDeVue = 'survol';
  // À bord : direction suivie (lissée), fin de la halte en cours à un arrêt
  // (0 hors halte), position de la dernière halte (le bus repart doucement
  // de là), altitude du sol sous la caméra (dernière connue).
  let capBord = 0;
  let finHalte = 0;
  let derniereHalteKm = -Infinity;
  let solCamera = null;
  let inclinaisonCamera = REGARD.chauffeur.inclinaison;
  const aBord = () => pointDeVue !== 'survol';
  // Couches cachées à bord, avec leur visibilité d'origine : les textes (noms
  // de rues, de lieux, de commerces), qui s'entassent sur l'horizon vus à
  // hauteur de rue, l'ombrage du relief et les ombres des bâtiments, à peine
  // visibles du sol. Sans elles, la vue à bord est bien plus fluide (mesuré :
  // de 15 à 20 images par seconde environ, Intel UHD 630).
  let couchesCacheesABord = [];

  // Bus qui suit le tracé, à la position du survol. Il s'oriente sur les
  // 20 m qui suivent : il prend les virages plus tôt et plus serré que la
  // caméra, dont la direction est lissée sur 120 m. À bord, il est invisible
  // (seuls ses phares éclairent la route, juste devant le chauffeur).
  const bus = aTrace ? creerBus(maplibre, { couleur: teinte }) : null;
  let capBus = parcours.capA(0, AVANCE_CAP_BUS_KM);
  const placerBus = () =>
    aBord()
      ? bus?.placer(
          parcours.pointA(Math.max(km - RECUL_BUS_BORD_KM, 0)),
          capBord
        )
      : bus?.placer(parcours.pointA(km), capBus);
  placerBus();
  // Change à chaque départ, à chaque pause et à chaque déplacement sur le
  // trajet : une approche interrompue ne relance pas le survol.
  let jeton = 0;
  // Ce que la caméra a déjà atteint : morceaux du tracé et arrêts, comptés
  // depuis le départ.
  let morceauxVus = 0;
  let arretsVus = 0;
  // Tracé entier et tous les arrêts affichés : avant le premier survol, après
  // la fin, ou en vue d'ensemble pendant une pause.
  let toutVisible = true;
  // La caméra est à sa place de survol, au point km du trajet : la reprise
  // part de là sans approche. Faux dès que la personne la déplace.
  let cameraSurTrace = false;
  let styleCharge = false;
  let pret = false;
  let detruit = false;
  // Jour ou nuit : l'ambiance n'existe qu'une fois le fond de carte chargé ;
  // un choix fait avant est appliqué à ce moment-là.
  let ambiance = null;
  let nuitVoulue = nuit;

  const changerEtat = suivant => {
    if (etat === suivant) return;
    etat = suivant;
    onEtatSurvol(suivant);
  };

  const detruire = () => {
    if (detruit) return;
    detruit = true;
    cancelAnimationFrame(image);
    clearTimeout(delai);
    ambiance?.detruire();
    carte.remove();
  };

  const changerAmbiance = versNuit => {
    nuitVoulue = versNuit;
    ambiance?.basculer(versNuit);
  };

  const echouer = type => {
    if (detruit) return;
    detruire();
    onErreur(type);
  };

  const signalerPret = () => {
    if (pret || detruit) return;
    pret = true;
    clearTimeout(delai);
    onPret();
  };

  // Si la carte tarde (réseau lent), on l'affiche telle quelle dès que le fond
  // est connu ; sans fond de carte, c'est un échec.
  const delai = setTimeout(
    () => (styleCharge ? signalerPret() : echouer('chargement')),
    DELAI_CHARGEMENT_MS
  );

  // --- Bulle d'un arrêt ou d'un lieu cliqué ------------------------------------

  // Bulle partagée, au-dessus des marqueurs. Fond blanc dans les deux thèmes
  // (theme-fixed), textes bruts : aucun HTML venu des données.
  const bulle = new Popup({
    offset: 20,
    maxWidth: '260px',
    className: 'theme-fixed z-10',
  });
  // Arrêt ou lieu dont la bulle est ouverte.
  let porteurBulle = null;
  bulle.on('close', () => {
    porteurBulle = null;
  });

  const ouvrirBulle = (porteur, position, contenu) => {
    bulle.setLngLat(position).setDOMContent(contenu).addTo(carte);
    porteurBulle = porteur;
  };

  const paragraphe = (classes, texte) => {
    const element = document.createElement('p');
    element.className = classes;
    element.textContent = texte;
    return element;
  };

  // --- Lieux des cibles desservis ----------------------------------------------

  // Seuls les lieux desservis (à moins de rayonM d'un arrêt, même règle que
  // C1) sont placés. Un lieu apparaît quand le survol atteint le premier arrêt
  // qui le dessert ; chaque arrêt atteint fait ensuite ressortir tous les
  // lieux qu'il dessert.
  // lieuxPlaces : [{ lieu, premier, arrets, element, pastille, marqueur,
  // visible, sortie, ressortie }] ; lieuxParArret[i] : ceux de l'arrêt i.
  let lieuxPlaces = [];
  let lieuxParArret = arrets.map(() => []);
  let rayonLieuxM = Number(rayonM) > 0 ? Number(rayonM) : 400;
  // Faux tant que les lieux ne sont pas connus : les bulles des arrêts n'en
  // parlent pas encore.
  let lieuxConnus = false;

  const nomLieu = lieu => lieu.nom || textes.cible(lieu.codeCible);
  const lieuxServis = m =>
    lieuxParArret[m.indice].map(({ lieu }) => ({
      nom: nomLieu(lieu),
      codeCible: lieu.codeCible,
    }));

  // Liste de lieux (pictogramme de la cible et nom), puis « et N autres ».
  const listeLieux = liste => {
    const bloc = document.createDocumentFragment();
    const ul = document.createElement('ul');
    ul.className = 'mt-1 space-y-1';
    liste.slice(0, LIEUX_MAX_BULLE).forEach(({ lieu }) => {
      const li = document.createElement('li');
      li.className = 'flex items-start gap-2 text-sm leading-snug text-gray-800';
      // HTML fixe : couleur et pictogramme de la cible.
      li.innerHTML = htmlPuceCible(lieu.codeCible, 18);
      const nom = document.createElement('span');
      nom.className = 'min-w-0';
      nom.textContent = nomLieu(lieu);
      li.append(nom);
      ul.append(li);
    });
    bloc.append(ul);
    if (liste.length > LIEUX_MAX_BULLE) {
      bloc.append(
        paragraphe(
          'mt-1 text-sm text-gray-600',
          textes.etAutres(liste.length - LIEUX_MAX_BULLE)
        )
      );
    }
    return bloc;
  };

  const contenuBulleLieu = l => {
    const bloc = document.createElement('div');
    bloc.className = 'pr-5';
    const cible = document.createElement('p');
    cible.className =
      'flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-gray-500';
    // HTML fixe : couleur et pictogramme de la cible.
    cible.innerHTML = htmlPuceCible(l.lieu.codeCible, 16);
    const libelleCible = document.createElement('span');
    libelleCible.textContent = textes.cible(l.lieu.codeCible);
    cible.append(libelleCible);
    bloc.append(
      cible,
      paragraphe(
        'text-base font-semibold leading-snug text-gray-900',
        nomLieu(l.lieu)
      ),
      paragraphe('mt-2 text-sm text-gray-700', textes.desserviPar)
    );
    const ul = document.createElement('ul');
    ul.className = 'mt-1 space-y-0.5 text-sm text-gray-800';
    l.arrets.slice(0, LIEUX_MAX_BULLE).forEach(m => {
      const li = document.createElement('li');
      li.textContent = m.libelle;
      ul.append(li);
    });
    bloc.append(ul);
    if (l.arrets.length > LIEUX_MAX_BULLE) {
      bloc.append(
        paragraphe(
          'mt-1 text-sm text-gray-600',
          textes.etAutres(l.arrets.length - LIEUX_MAX_BULLE)
        )
      );
    }
    return bloc;
  };

  // Les lieux d'un arrêt sont listés dans sa bulle, que l'on atteint au
  // clavier : leurs pastilles restent hors de la tabulation.
  const creerLieu = (lieu, arretsServant) => {
    const element = document.createElement('div');
    element.className = 'cursor-pointer';
    element.style.zIndex = Z_LIEU;
    element.setAttribute('aria-hidden', 'true');
    element.title = `${nomLieu(lieu)} · ${textes.cible(lieu.codeCible)}`;
    // HTML fixe : couleur et pictogramme de la cible.
    element.innerHTML = htmlLieuCible(lieu.codeCible, {
      taille: TAILLE_LIEU,
      icone: ICONE_LIEU,
    });
    const l = {
      lieu,
      premier: arretsServant[0].indice,
      arrets: arretsServant,
      element,
      pastille: element.firstElementChild,
      marqueur: new Marker({ element }).setLngLat(lieu.coordonnees),
      visible: false,
      sortie: null,
      ressortie: null,
    };
    element.addEventListener('click', evenement => {
      evenement.stopPropagation();
      pause();
      ouvrirBulle(l, lieu.coordonnees, contenuBulleLieu(l));
    });
    return l;
  };

  // --- Nom affiché au passage d'un arrêt ----------------------------------------

  // Un seul nom à la fois : celui de l'arrêt que la caméra vient d'atteindre.
  let etiquette = null;

  const retirerEtiquette = ({ fondu = false } = {}) => {
    const courante = etiquette;
    if (!courante) return;
    etiquette = null;
    courante.m.element.style.zIndex = Z_ARRET;
    const opacite = Number(getComputedStyle(courante.bulle).opacity) || 0;
    courante.animation?.cancel();
    const sortie =
      fondu && opacite > 0
        ? animer(courante.bulle, [{ opacity: opacite }, { opacity: 0 }], {
            duration: 150,
            fill: 'forwards',
          })
        : null;
    if (sortie) sortie.onfinish = () => courante.racine.remove();
    else courante.racine.remove();
  };

  const afficherEtiquette = m => {
    retirerEtiquette({ fondu: true });
    const { racine, bulle: texte } = creerEtiquette(
      m.arret.nom || textes.arretSansNom,
      comptesParCible(lieuxParArret[m.indice])
    );
    m.element.append(racine);
    // Au-dessus des pastilles voisines.
    m.element.style.zIndex = Z_ARRET_NOMME;
    const courante = { m, racine, bulle: texte, animation: null };
    const fin = () => {
      if (etiquette === courante) {
        etiquette = null;
        m.element.style.zIndex = Z_ARRET;
      }
      racine.remove();
    };
    courante.animation = animer(texte, imagesEtiquette, {
      duration: DUREE_ETIQUETTE_MS,
      fill: 'forwards',
    });
    if (courante.animation) courante.animation.onfinish = fin;
    else setTimeout(fin, DUREE_ETIQUETTE_MS);
    etiquette = courante;
  };

  // Le nom reste figé pendant une pause, comme le reste du survol.
  const figerEtiquette = () => {
    if (etiquette?.animation?.playState === 'running') {
      etiquette.animation.pause();
    }
  };
  const relancerEtiquette = () => {
    if (etiquette?.animation?.playState === 'paused') {
      etiquette.animation.play();
    }
  };

  // --- Arrêts et lieux : montrer, cacher ----------------------------------------

  const montrerMarqueur = (o, { anime = false } = {}) => {
    if (o.visible) return;
    o.visible = true;
    o.sortie?.cancel();
    o.sortie = null;
    o.marqueur.addTo(carte);
    if (anime) {
      animer(o.pastille, apparition, { duration: 450, easing: 'ease-out' });
    }
  };

  // Un marqueur caché sort de la page : il ne peut plus être cliqué ni atteint
  // au clavier.
  const cacherMarqueur = (o, { anime = false } = {}) => {
    if (!o.visible) return;
    o.visible = false;
    if (etiquette?.m === o) retirerEtiquette();
    if (porteurBulle === o) bulle.remove();
    if (o.element.contains(document.activeElement)) carte.getCanvas().focus();
    const sortie = anime
      ? animer(o.pastille, disparition, {
          duration: 200,
          easing: 'ease-in',
          fill: 'forwards',
        })
      : null;
    if (!sortie) {
      o.marqueur.remove();
      return;
    }
    o.sortie = sortie;
    sortie.onfinish = () => {
      if (o.sortie !== sortie) return;
      o.sortie = null;
      o.marqueur.remove();
      // Rend à la pastille son aspect normal pour sa prochaine apparition.
      sortie.cancel();
    };
  };

  const faireRessortir = l => {
    l.ressortie?.cancel();
    l.ressortie = animer(l.pastille, ressortir, {
      duration: 700,
      easing: 'ease-in-out',
    });
  };

  // --- Arrêts ---------------------------------------------------------------

  const contenuBulleArret = m => {
    const bloc = document.createElement('div');
    bloc.className = 'pr-5';
    bloc.append(
      paragraphe(
        'text-xs font-semibold uppercase tracking-wide text-gray-500',
        textes.arretNumero(m.arret.ordre)
      ),
      paragraphe(
        'text-base font-semibold leading-snug text-gray-900',
        m.arret.nom || textes.arretSansNom
      )
    );
    if (lieuxConnus) {
      const servis = lieuxParArret[m.indice];
      bloc.append(
        paragraphe(
          'mt-2 text-sm text-gray-700',
          servis.length > 0
            ? textes.lieuxArret(servis.length, rayonLieuxM)
            : textes.aucunLieu(rayonLieuxM)
        )
      );
      if (servis.length > 0) bloc.append(listeLieux(servis));
    }
    return bloc;
  };

  const marqueurs = arrets.map((arret, indice) => {
    const libelle = `${arret.retour && textes.sensRetour ? `${textes.sensRetour} · ` : ''}${arret.ordre}. ${arret.nom || textes.arretSansNom}`;
    const bouton = document.createElement('button');
    bouton.type = 'button';
    bouton.className = 'cursor-pointer rounded-full';
    bouton.style.zIndex = Z_ARRET;
    bouton.title = libelle;
    bouton.setAttribute('aria-label', libelle);
    // Même pastille que sur la carte 2D (numéro et couleur contrôlée seulement ;
    // cerclée pour un arrêt du retour).
    bouton.innerHTML = htmlArretNumerote(arret.ordre, teinte, arret.retour);
    const m = {
      arret,
      indice,
      libelle,
      km: kmsArrets[indice],
      element: bouton,
      pastille: bouton.firstElementChild,
      marqueur: new Marker({ element: bouton }).setLngLat(arret.coordonnees),
      visible: false,
      sortie: null,
    };
    bouton.addEventListener('click', evenement => {
      // Sans cela, la carte reçoit aussi le clic et referme aussitôt la bulle.
      evenement.stopPropagation();
      pause();
      if (etiquette?.m === m) retirerEtiquette();
      ouvrirBulle(m, arret.coordonnees, contenuBulleArret(m));
    });
    return m;
  });
  marqueurs.forEach(m => montrerMarqueur(m));

  // --- Ce qui est affiché : tout, ou seulement le chemin parcouru -------------

  const etatMorceau = (indice, cache) =>
    carte.setFeatureState({ source: 'trace', id: indice + 1 }, { cache });

  const lieuAtteint = l => toutVisible || l.premier < arretsVus;
  const appliquerLieux = ({ anime = false } = {}) =>
    lieuxPlaces.forEach(l =>
      lieuAtteint(l) ? montrerMarqueur(l) : cacherMarqueur(l, { anime })
    );

  const toutMontrer = () => {
    toutVisible = true;
    if (aTrace) carte.removeFeatureState({ source: 'trace' });
    marqueurs.forEach(m => montrerMarqueur(m));
    appliquerLieux();
  };

  // Cache la partie du trajet que la caméra n'a pas encore atteinte.
  const masquerLaSuite = () => {
    toutVisible = false;
    if (aTrace) {
      for (let k = morceauxVus; k < morceaux.length; k += 1) {
        etatMorceau(k, true);
      }
    }
    marqueurs.slice(arretsVus).forEach(m => cacherMarqueur(m, { anime: true }));
    appliquerLieux({ anime: true });
  };

  // Arrêt atteint pendant le survol : les lieux qu'il dessert apparaissent,
  // ou ressortent s'ils étaient déjà là (desservis par un arrêt précédent).
  const marquerLieux = m =>
    lieuxParArret[m.indice].forEach(l =>
      l.visible ? faireRessortir(l) : montrerMarqueur(l, { anime: true })
    );

  // Fait apparaître le tracé jusqu'à la caméra, et les arrêts qu'elle atteint.
  const revelerJusqua = position => {
    while (morceauxVus < seuils.length && seuils[morceauxVus] <= position) {
      etatMorceau(morceauxVus, false);
      morceauxVus += 1;
    }
    let atteint = null;
    while (
      arretsVus < marqueurs.length &&
      marqueurs[arretsVus].km <= position + TOLERANCE_ARRET_KM
    ) {
      atteint = marqueurs[arretsVus];
      arretsVus += 1;
      montrerMarqueur(atteint, { anime: true });
      marquerLieux(atteint);
    }
    if (atteint) {
      afficherEtiquette(atteint);
      onArretAtteint(atteint.arret, lieuxServis(atteint));
    }
  };

  // Après un déplacement sur le trajet : tout ce qui précède la position est
  // visible, la suite est cachée (sans animation, sauf en quittant la vue
  // d'ensemble).
  const placerRevelation = position => {
    const morceauxCible = nombreJusqua(seuils, position);
    const arretsCible = nombreJusqua(kmsArrets, position + TOLERANCE_ARRET_KM);
    if (toutVisible) {
      morceauxVus = morceauxCible;
      arretsVus = arretsCible;
      masquerLaSuite();
      return;
    }
    if (aTrace) {
      const debut = Math.min(morceauxVus, morceauxCible);
      const fin = Math.max(morceauxVus, morceauxCible);
      for (let k = debut; k < fin; k += 1) etatMorceau(k, k >= morceauxCible);
    }
    morceauxVus = morceauxCible;
    arretsVus = arretsCible;
    marqueurs.forEach((m, i) =>
      i < arretsVus ? montrerMarqueur(m) : cacherMarqueur(m)
    );
    appliquerLieux();
  };

  // Lieux connus (ou relus) : ils sont placés selon l'avancement du survol.
  const definirLieux = (liste, rayon) => {
    if (detruit) return;
    lieuxPlaces.forEach(l => {
      if (porteurBulle === l) bulle.remove();
      l.sortie?.cancel();
      l.marqueur.remove();
    });
    lieuxPlaces = [];
    lieuxParArret = marqueurs.map(() => []);
    if (Number(rayon) > 0) rayonLieuxM = Number(rayon);
    lieuxConnus = Array.isArray(liste);
    if (!lieuxConnus) return;
    const valides = liste.filter(
      lieu =>
        Array.isArray(lieu?.coordonnees) &&
        lieu.coordonnees.length >= 2 &&
        lieu.coordonnees.every(Number.isFinite)
    );
    const { parArret, arretsDuLieu } = lieuxDesArrets(
      marqueurs.map(m => m.arret.coordonnees),
      valides.map(lieu => lieu.coordonnees),
      rayonLieuxM
    );
    const places = new Map();
    valides.forEach((lieu, p) => {
      if (arretsDuLieu[p].length === 0) return;
      const l = creerLieu(
        lieu,
        arretsDuLieu[p].map(i => marqueurs[i])
      );
      places.set(p, l);
      lieuxPlaces.push(l);
    });
    lieuxParArret = parArret.map(indices => indices.map(p => places.get(p)));
    appliquerLieux();
  };

  // --- Arrêts voisins de la position du survol ---------------------------------

  // Premier arrêt devant la position (à plus de 10 m).
  const indiceSuivant = () => nombreJusqua(kmsArrets, km + ECART_ARRETS_KM);
  // Arrêt où ramène « Arrêt précédent », -1 s'il n'y en a pas.
  const indicePrecedent = () => {
    const dernier = indiceSuivant() - 1;
    if (dernier < 0) return -1;
    const ecart = km - kmsArrets[dernier];
    // Une seconde et demie de trajet, à la vitesse du survol ou du bus.
    const reculKm =
      (aBord() ? VITESSE_BORD_KM_S : vitesseKmS) * RECUL_PRECEDENT_S;
    if (ecart > reculKm) return dernier;
    const avant = nombreJusqua(kmsArrets, kmsArrets[dernier] - ECART_ARRETS_KM) - 1;
    if (avant >= 0) return avant;
    return ecart > ECART_ARRETS_KM ? dernier : -1;
  };

  let voisins = null;
  const signalerVoisins = () => {
    const precedent = indicePrecedent() >= 0;
    const suivant = indiceSuivant() < marqueurs.length;
    if (voisins?.precedent === precedent && voisins?.suivant === suivant) return;
    voisins = { precedent, suivant };
    onVoisins(voisins);
  };

  // L'écran du bus change tous les 10 mètres, même après un saut sur la barre.
  let dernierGuidage = null;
  const signalerProchain = () => {
    if (!aBord()) return;
    const indice = nombreJusqua(kmsArrets, km + TOLERANCE_ARRET_KM);
    const arret = marqueurs[indice]?.arret ?? null;
    const restant = (kmsArrets[indice] ?? parcours.longueurKm) - km;
    const distanceM = Math.ceil(Math.max(0, restant) * 100) * 10;
    if (dernierGuidage?.arret === arret && dernierGuidage.distanceM === distanceM) {
      return;
    }
    dernierGuidage = { arret, distanceM };
    onGuidage(dernierGuidage);
  };

  // Seule la branche empruntée est éclairée au carrefour. Ce court ruban
  // avance par pas de 25 m pour éviter de recharger la géométrie à chaque image.
  let dernierDebutGuide = null;
  const placerGuide = () => {
    const source = carte.getSource(ID_GUIDE);
    if (!source) return;
    const retour = km >= kmFinAller;
    const debut = Math.max(retour ? kmFinAller : 0, Math.floor(km / 0.025) * 0.025);
    if (debut === dernierDebutGuide) return;
    dernierDebutGuide = debut;
    const finDuSens = retour ? parcours.longueurKm : Math.min(kmFinAller, parcours.longueurKm);
    const fin = Math.min(debut + 0.15, finDuSens);
    source.setData({
      type: 'Feature',
      properties: { retour },
      geometry: {
        type: 'LineString',
        coordinates: portionDuTrace(coordonnees, parcours, debut, fin),
      },
    });
  };

  // --- Caméra : au-dessus du trajet, ou à bord du bus ---------------------------

  // Survol : au-dessus du point km, inclinée, tournée dans le sens de la marche.
  const cameraSurvol = () => ({
    center: parcours.pointA(km),
    bearing: cap,
    pitch: INCLINAISON,
    zoom: zoomVol,
  });

  // À bord : aux yeux du chauffeur, au point km, à sa hauteur au-dessus de
  // la route, tourné dans la direction suivie.
  const lireRoute = () => {
    const point = parcours.pointA(km);
    const sol = solConnu(carte.queryTerrainElevation(point), solCamera);
    const avance = Math.min(AVANCE_CAP_BORD_KM, parcours.longueurKm - km);
    const devant = solConnu(carte.queryTerrainElevation(parcours.pointA(km + avance)), sol);
    return { point, sol, inclinaison: inclinaisonRoute(sol, devant, avance * 1000) };
  };
  const cameraBord = () => {
    const { point, sol, inclinaison } = lireRoute();
    solCamera = sol;
    inclinaisonCamera = inclinaison;
    placerGuide();
    // Le centre de la carte est d'abord posé à la hauteur du sol : MapLibre le
    // place alors sur la route, à quelques dizaines de mètres devant. Resté
    // plus haut (au-dessus de la caméra, après le survol), il partirait à
    // 10 km, et le plan de coupe de la caméra, qui suit le zoom, effacerait
    // tout ce qui est à moins d'une centaine de mètres.
    if (Math.abs(carte.getCenterElevation() - solCamera) > 0.01) {
      carte.setCenterElevation(solCamera);
    }
    const { hauteurM } = REGARD[pointDeVue];
    return carte.calculateCameraOptionsFromCameraLngLatAltRotation(
      point,
      solCamera + hauteurM,
      capBord,
      inclinaison
    );
  };

  const placerCamera = () =>
    carte.jumpTo(aBord() ? cameraBord() : cameraSurvol());

  // Réglages du fond de carte à bord (relief, bâtiments, textes, ombres) :
  // appliqués dès qu'il est chargé.
  const appliquerStyleBord = actif => {
    if (!styleCharge) return;
    carte.setTerrain({
      source: 'relief',
      exaggeration: actif ? EXAGERATION_BORD : EXAGERATION_RELIEF,
    });
    couchesCacheesABord.forEach(({ id, visibilite }) =>
      carte.setLayoutProperty(id, 'visibility', actif ? 'none' : visibilite)
    );
    for (const id of [ID_CHAUSSEE, ID_GUIDE_BORDURE, ID_GUIDE]) {
      if (carte.getLayer(id)) carte.setLayoutProperty(id, 'visibility', actif ? 'visible' : 'none');
    }
    ambiance?.reglerOpaciteBatiments(
      actif ? OPACITE_BATIMENTS_BORD : OPACITE_BATIMENTS
    );
  };

  // Entrée ou sortie des vues à bord : la caméra suit le bus (commandes de
  // la carte coupées), voit plus large, descend au ras du sol, et le bus
  // s'efface. En sortant, la distance maximale de la caméra n'est rétablie
  // qu'une fois celle-ci remontée (voir changerPointDeVue).
  let reglagesBord = false;
  const appliquerReglagesBord = actif => {
    if (reglagesBord === actif) return;
    reglagesBord = actif;
    COMMANDES_CARTE.forEach(nom =>
      actif ? carte[nom]?.disable() : carte[nom]?.enable()
    );
    bus?.aBord(actif);
    // Au ras du sol, la caméra regarde vers l'horizon : son centre ne doit
    // plus être collé au relief.
    carte.setCenterClampedToGround(!actif);
    // Vue à travers un pare-brise ou une vitre, sans texte à lire : une
    // image moins fine suffit, et soulage les écrans très denses.
    carte.setPixelRatio(
      actif ? Math.min(PIXELS_BORD, PIXELS_SURVOL) : PIXELS_SURVOL
    );
    if (actif) {
      carte.setMaxZoom(ZOOM_MAX_BORD);
      carte.setMaxPitch(REGARD.chauffeur.inclinaisonMax);
      carte.setVerticalFieldOfView(
        champVerticalBord(conteneur.clientWidth, conteneur.clientHeight)
      );
    } else {
      carte.setMaxPitch(INCLINAISON_MAX);
      carte.setVerticalFieldOfView(CHAMP_CAMERA);
    }
    appliquerStyleBord(actif);
  };

  // Caméra à l'arrêt, à bord : si le relief sous elle vient d'arriver, elle
  // se recale à la bonne hauteur.
  const recalerCamera = () => {
    if (!aBord() || etat === 'vol' || detruit) return;
    const { sol, inclinaison } = lireRoute();
    if (
      solCamera === null ||
      Math.abs(sol - solCamera) > ECART_SOL_RECALAGE_M ||
      Math.abs(inclinaison - inclinaisonCamera) > 0.3
    ) {
      placerCamera();
    }
  };

  const pause = () => {
    if (etat !== 'vol') return;
    jeton += 1;
    cancelAnimationFrame(image);
    figerEtiquette();
    changerEtat('pause');
    carte.stop();
  };

  // Lance l'action après le prochain rendu de la carte, sauf si le survol a
  // changé d'état entre-temps. Après avoir montré ou caché beaucoup de
  // morceaux, ce rendu-là est plus long : la caméra ne part qu'ensuite, pour
  // bouger sans à-coup.
  const apresRendu = action => {
    const attendu = jeton;
    carte.once('render', () => {
      if (!detruit && jeton === attendu) action();
    });
    carte.triggerRepaint();
  };

  // Pendant une pause, la vue d'ensemble montre le trajet entier, sans le nom
  // resté figé ; la reprise cachera de nouveau la partie qui reste à parcourir.
  const vueEnsemble = () => {
    // La vue d'ensemble se regarde d'en haut : on descend d'abord du bus.
    if (aBord()) {
      changerPointDeVue('survol');
      onPointDeVue('survol');
    }
    pause();
    cameraSurTrace = false;
    const cadrerTout = () => {
      const cadre = cadrer();
      if (cadre)
        carte.easeTo({
          ...cadre,
          bearing: 0,
          pitch: INCLINAISON,
          duration: 1500,
        });
    };
    if (toutVisible) {
      cadrerTout();
      return;
    }
    retirerEtiquette();
    toutMontrer();
    apresRendu(cadrerTout);
  };

  const terminer = () => {
    revelerJusqua(parcours.longueurKm);
    toutMontrer();
    changerEtat('arret');
    signalerVoisins();
    signalerProchain();
  };

  // Un pas du bus à bord : il ralentit avant chaque arrêt, s'y arrête une
  // seconde et demie, puis repart doucement.
  const avancerABord = (dt, maintenant) => {
    if (finHalte) {
      if (maintenant < finHalte) return;
      finHalte = 0;
    }
    const halte = prochaineHalte(
      kmsArrets,
      km,
      derniereHalteKm,
      ECART_ARRETS_KM
    );
    const kmHalte = halte < 0 ? Infinity : kmsArrets[halte];
    const depuis = Number.isFinite(derniereHalteKm) ? derniereHalteKm : 0;
    const facteur = facteurVitesse(
      Math.min(kmHalte, parcours.longueurKm) - km,
      km - depuis
    );
    const suivant = km + VITESSE_BORD_KM_S * facteur * dt;
    if (suivant >= kmHalte) {
      km = kmHalte;
      derniereHalteKm = kmHalte;
      finHalte = maintenant + DUREE_HALTE_MS / Math.max(0.1, lireVitesse());
    } else {
      km = Math.min(suivant, parcours.longueurKm);
    }
    capBord +=
      ecartAngle(capBord, parcours.capA(km, AVANCE_CAP_BORD_KM)) *
      (1 - Math.exp(-dt / LISSAGE_CAP_BORD_S));
  };

  const avancer = dernier => {
    image = requestAnimationFrame(maintenant => {
      // Onglet resté en arrière-plan : on repart d'où on était, sans saut.
      const dt =
        Math.min(Math.max(maintenant - dernier, 0) / 1000, 0.1) *
        Math.max(0.1, lireVitesse());
      if (aBord()) {
        avancerABord(dt, maintenant);
      } else {
        km = Math.min(km + vitesseKmS * dt, parcours.longueurKm);
        cap +=
          ecartAngle(cap, parcours.capA(km)) *
          (1 - Math.exp(-dt / LISSAGE_CAP_S));
      }
      capBus +=
        ecartAngle(capBus, parcours.capA(km, AVANCE_CAP_BUS_KM)) *
        (1 - Math.exp(-dt / LISSAGE_CAP_BUS_S));
      placerBus();
      placerCamera();
      cameraSurTrace = true;
      revelerJusqua(km);
      onProgression(km / parcours.longueurKm);
      signalerVoisins();
      signalerProchain();
      // En bout de trajet, le bus finit sa halte au terminus.
      if (km >= parcours.longueurKm && !finHalte) {
        terminer();
        return;
      }
      avancer(maintenant);
    });
  };

  // Départ : le tracé et les arrêts s'effacent, la caméra rejoint le début du
  // trajet, puis le tracé se dessine derrière elle. Reprise après une pause :
  // si la caméra a quitté le trajet, elle rejoint en douceur sa place, puis
  // avance ; sinon, le survol repart tout de suite.
  const survoler = () => {
    if (etat === 'vol' || parcours.longueurKm <= 0) return;
    bulle.remove();
    if (etat === 'arret') {
      km = 0;
      capBus = parcours.capA(0, AVANCE_CAP_BUS_KM);
      capBord = parcours.capA(0, AVANCE_CAP_BORD_KM);
      finHalte = 0;
      derniereHalteKm = -Infinity;
      placerBus();
      morceauxVus = 0;
      arretsVus = 0;
      cameraSurTrace = false;
      onProgression(0);
      signalerVoisins();
      signalerProchain();
      retirerEtiquette();
      masquerLaSuite();
    } else if (toutVisible) {
      masquerLaSuite();
    }
    jeton += 1;
    changerEtat('vol');
    // À bord, le bus repart d'où il est, sans approche de la caméra.
    if (aBord()) {
      relancerEtiquette();
      placerCamera();
      avancer(performance.now());
      return;
    }
    if (cameraSurTrace) {
      // La caméra garde sa direction : le survol la lisse ensuite.
      cap = carte.getBearing();
      relancerEtiquette();
      apresRendu(() => avancer(performance.now()));
      return;
    }
    cap = parcours.capA(km);
    apresRendu(() =>
      carte.easeTo(
        {
          center: parcours.pointA(km),
          bearing: cap,
          pitch: INCLINAISON,
          zoom: zoomVol,
          duration: DUREE_APPROCHE_MS,
        },
        { approche: jeton }
      )
    );
  };

  // Déplace le survol à une part du trajet (de 0 à 1) : tout ce qui précède
  // est visible, la suite cachée, et la caméra se place au-dessus. En vol, le
  // survol continue d'ici ; sinon, il reste en pause ici (« Reprendre »).
  const allerA = part => {
    if (detruit || !aTrace || parcours.longueurKm <= 0) return;
    const enVol = etat === 'vol';
    // Une approche ou une avance en cours s'arrête.
    jeton += 1;
    cancelAnimationFrame(image);
    carte.stop();
    bulle.remove();
    retirerEtiquette();
    km = Math.min(Math.max(Number(part) || 0, 0), 1) * parcours.longueurKm;
    placerRevelation(km);
    cap = parcours.capA(km);
    capBus = parcours.capA(km, AVANCE_CAP_BUS_KM);
    capBord = parcours.capA(km, AVANCE_CAP_BORD_KM);
    // À bord, le bus repart d'ici en douceur, comme d'un arrêt.
    finHalte = 0;
    derniereHalteKm = km;
    placerBus();
    placerCamera();
    cameraSurTrace = true;
    onProgression(km / parcours.longueurKm);
    signalerVoisins();
    signalerProchain();
    if (enVol) avancer(performance.now());
    else changerEtat('pause');
  };

  // Saut à un arrêt : il s'affiche comme si le survol venait de l'atteindre
  // (nom, lieux desservis, annonce).
  const allerAArret = indice => {
    const m = marqueurs[indice];
    if (!m || parcours.longueurKm <= 0) return;
    allerA(m.km / parcours.longueurKm);
    afficherEtiquette(m);
    marquerLieux(m);
    onArretAtteint(m.arret, lieuxServis(m));
  };
  const arretPrecedent = () => allerAArret(indicePrecedent());
  const arretSuivant = () => allerAArret(indiceSuivant());

  // Passe au-dessus du trajet ou à bord du bus, au même point du trajet. En
  // vol, le trajet continue dans la nouvelle vue (le bus roule à sa vitesse,
  // bien plus lente que le survol) ; sinon, la caméra se place, prête à
  // repartir.
  const changerPointDeVue = suivant => {
    if (detruit) return;
    const voulu = POINTS_DE_VUE.includes(suivant) ? suivant : 'survol';
    // Monter à bord suppose un trajet.
    if (voulu !== 'survol' && (!aTrace || parcours.longueurKm <= 0)) return;
    if (voulu === pointDeVue) return;
    const enVol = etat === 'vol';
    // Une approche ou une avance en cours s'arrête.
    jeton += 1;
    cancelAnimationFrame(image);
    carte.stop();
    bulle.remove();
    pointDeVue = voulu;
    finHalte = 0;
    if (voulu === 'survol') {
      cap = parcours.capA(km);
      appliquerReglagesBord(false);
      placerBus();
      placerCamera();
      // La caméra est remontée : elle retrouve sa distance minimale au sol.
      carte.setMaxZoom(ZOOM_MAX_CAMERA);
    } else {
      preparerMontee();
      appliquerReglagesBord(true);
      placerBus();
      placerCamera();
      signalerProchain();
    }
    cameraSurTrace = true;
    if (enVol) apresRendu(() => avancer(performance.now()));
  };

  // Juste avant de monter à bord depuis le survol : direction de la route, et
  // altitude du sol relevée tant que le relief du survol est affiché. Une fois
  // le relief changé (hauteur réelle), MapLibre ne la connaît qu'après l'avoir
  // redessiné, et répondrait 0 m, sous les collines.
  function preparerMontee() {
    capBord = parcours.capA(km, AVANCE_CAP_BORD_KM);
    const solSurvol = carte.queryTerrainElevation(parcours.pointA(km));
    if (Number.isFinite(solSurvol) && solSurvol !== 0) {
      solCamera = (solSurvol / EXAGERATION_RELIEF) * EXAGERATION_BORD;
    }
  }

  carte.on('moveend', evenement => {
    if (etat === 'vol' && evenement.approche === jeton) {
      relancerEtiquette();
      avancer(performance.now());
    }
  });

  // Dès que la personne prend la main (glisser, molette, boutons de zoom,
  // boussole), le survol se met en pause : « Reprendre » le relance.
  carte.on('mousedown', pause);
  carte.on('touchstart', pause);
  carte.on('wheel', pause);
  carte.on('movestart', evenement => {
    if (!evenement.originalEvent) return;
    cameraSurTrace = false;
    pause();
  });

  // Lieux déjà connus à l'ouverture, boutons d'arrêt et prochain arrêt de
  // départ.
  if (Array.isArray(lieux)) definirLieux(lieux, rayonM);
  signalerVoisins();
  signalerProchain();

  // --- Fond, relief et tracé ------------------------------------------------

  carte.addControl(
    new NavigationControl({ visualizePitch: true }),
    'top-right'
  );

  carte.once('style.load', () => {
    styleCharge = true;

    // Le fond "bright" (le même que la page Carte) ne contient pas de
    // bâtiments extrudés : on reprend ceux du style liberty pour conserver la
    // ville en volume. Fenêtres éclairées, ombres portées et nuit s'appuient
    // dessus (première couche fill-extrusion du style).
    const styleCourant = carte.getStyle();
    if (
      styleCourant.sources?.openmaptiles &&
      !(styleCourant.layers || []).some(couche => couche.type === 'fill-extrusion')
    ) {
      const premiereEtiquette = (styleCourant.layers || []).find(
        couche => couche.type === 'symbol'
      );
      carte.addLayer(
        {
          id: 'building-3d',
          type: 'fill-extrusion',
          source: 'openmaptiles',
          'source-layer': 'building',
          minzoom: 14,
          filter: ['!', ['has', 'hide_3d']],
          paint: {
            'fill-extrusion-base': ['get', 'render_min_height'],
            'fill-extrusion-color': 'hsl(35,8%,85%)',
            'fill-extrusion-height': ['get', 'render_height'],
            'fill-extrusion-opacity': 0.8,
          },
        },
        premiereEtiquette?.id
      );
    }

    // Deux sources séparées, comme le recommande MapLibre : une pour le relief,
    // une pour son ombrage.
    carte.addSource('relief', configuration.terrain);
    carte.addSource('relief-ombrage', configuration.terrain);
    carte.setTerrain({
      source: 'relief',
      exaggeration: reglagesBord ? EXAGERATION_BORD : EXAGERATION_RELIEF,
    });

    const couches = carte.getStyle().layers || [];

    // Bâtiments un peu transparents : le tracé reste visible quand il passe
    // derrière eux. De loin, où ils sont nombreux et le tracé fin, ils
    // s'effacent davantage.
    couches
      .filter(couche => couche.type === 'fill-extrusion')
      .forEach(couche =>
        carte.setPaintProperty(
          couche.id,
          'fill-extrusion-opacity',
          OPACITE_BATIMENTS
        )
      );

    // Ombrage des pentes sous les routes, pour ne pas les ternir. Sa lumière
    // vient du soleil ou de la lune (voir ambianceCarte3d).
    const premiereRoute = couches.find(
      couche => couche['source-layer'] === 'transportation'
    );
    carte.addLayer(
      {
        id: 'relief-ombrage',
        type: 'hillshade',
        source: 'relief-ombrage',
        paint: { 'hillshade-illumination-anchor': 'map' },
      },
      premiereRoute?.id
    );

    // Chaussée des vues à bord, sous les routes du fond de carte (cachées à
    // bord) ; invisible en survol.
    if (premiereRoute?.source) {
      carte.addLayer(
        {
          id: ID_CHAUSSEE,
          type: 'line',
          source: premiereRoute.source,
          'source-layer': 'transportation',
          filter: [
            'all',
            ['==', ['geometry-type'], 'LineString'],
            ['match', ['get', 'class'], CLASSES_CHAUSSEE, true, false],
            ['!=', ['get', 'brunnel'], 'tunnel'],
          ],
          layout: {
            'line-cap': 'round',
            'line-join': 'round',
            visibility: reglagesBord ? 'visible' : 'none',
          },
          paint: {
            'line-color': [
              'match',
              ['get', 'surface'],
              'unpaved',
              COULEUR_TERRE,
              COULEUR_ASPHALTE,
            ],
            'line-width': largeurAuSol(cadreInitial.center[1], LARGEUR_CHAUSSEE_M),
          },
        },
        premiereRoute.id
      );
    }

    if (aTrace) {
      carte.addSource('trace', {
        type: 'geojson',
        // Sans simplification : sinon les petits morceaux disparaîtraient
        // quand on dézoome.
        tolerance: 0,
        data: {
          type: 'FeatureCollection',
          features: morceaux.map((morceau, indice) => ({
            type: 'Feature',
            id: indice + 1,
            properties: proprietesMorceau(indice),
            geometry: { type: 'LineString', coordinates: morceau.coordonnees },
          })),
        },
      });
      // Bouts plats : les morceaux se raccordent sans bourrelet, et les
      // tirets du retour ont des bouts nets.
      const forme = { 'line-cap': 'butt', 'line-join': 'round' };
      // Liseré blanc : le tracé reste lisible sur les routes du fond de carte.
      // Il s'interrompt avec les tirets du retour.
      carte.addLayer({
        id: 'trace-lisere',
        type: 'line',
        source: 'trace',
        layout: forme,
        paint: {
          'line-color': '#ffffff',
          'line-width': 12,
          'line-opacity': OPACITE_MORCEAU,
        },
      });
      // Même couleur que sur la carte 2D, mais plus épais : le tracé est peint
      // sur le sol, et l'inclinaison de la caméra l'amincit (jusqu'à moitié
      // moins sur les tronçons vus de côté, et davantage au loin).
      carte.addLayer({
        id: 'trace',
        type: 'line',
        source: 'trace',
        layout: forme,
        paint: {
          // Couleur fixée à la création (aucune animation de peinture).
          'line-color': ['case', ['get', 'retour'], teinteRetour, teinte],
          'line-width': 8,
          'line-opacity': OPACITE_MORCEAU,
        },
      });

      carte.addSource(ID_GUIDE, {
        type: 'geojson',
        tolerance: 0,
        maxzoom: 20,
        data: { type: 'FeatureCollection', features: [] },
      });
      for (const [id, largeur, couleurGuide] of [
        [ID_GUIDE_BORDURE, 1.1, '#ffffff'],
        [ID_GUIDE, 0.75, ['case', ['get', 'retour'], teinteRetour, teinte]],
      ]) {
        carte.addLayer({
          id,
          type: 'line',
          source: ID_GUIDE,
          layout: {
            'line-cap': 'round',
            'line-join': 'round',
            visibility: reglagesBord ? 'visible' : 'none',
          },
          paint: {
            'line-color': couleurGuide,
            'line-width': largeurAuSol(cadreInitial.center[1], largeur),
          },
        });
      }
      if (reglagesBord) placerGuide();
    }

    // Le bus, par-dessus le tracé.
    if (bus) carte.addLayer(bus);

    // Soleil, ciel, ombres portées, et tout ce qui change la nuit. Le tracé
    // et les arrêts gardent leurs couleurs ; le bus allume ses phares.
    ambiance = installerAmbiance(carte, {
      conteneur,
      couches,
      latitude: cadreInitial.center[1],
      idRelief: 'relief-ombrage',
      opaciteBatiments: OPACITE_BATIMENTS,
      nuit: nuitVoulue,
      onNiveau: niveau => bus?.regler(niveau),
    });
    // Couches cachées à bord : textes, ombrage du relief, ombres portées
    // (celles de l'ambiance comprises, d'où la lecture après son
    // installation), et routes du fond de carte, remplacées par la chaussée
    // (les lampadaires de l'ambiance restent).
    couchesCacheesABord = (carte.getStyle().layers || [])
      .filter(
        couche =>
          couche.id === 'trace' ||
          couche.id === 'trace-lisere' ||
          couche.type === 'symbol' ||
          couche.type === 'hillshade' ||
          couche.id === ID_OMBRES ||
          (couche.type === 'line' &&
            couche['source-layer'] === 'transportation' &&
            couche.id !== ID_CHAUSSEE &&
            !couche.id.startsWith('ambiance-'))
      )
      .map(couche => ({
        id: couche.id,
        visibilite: couche.layout?.visibility ?? 'visible',
      }));
    // Déjà à bord (choix fait pendant le chargement) : bâtiments opaques,
    // couches cachées.
    if (reglagesBord) appliquerStyleBord(true);
  });

  // La vue d'ensemble dépend de la taille de l'écran : la distance maximale
  // de la caméra la suit. À bord, le champ de vision suit la forme de l'écran.
  carte.on('resize', () => {
    const cadre = cadrer();
    if (cadre) carte.setMinZoom(zoomMinimal(cadre.zoom));
    if (!aBord()) return;
    carte.setVerticalFieldOfView(
      champVerticalBord(conteneur.clientWidth, conteneur.clientHeight)
    );
    if (etat !== 'vol') placerCamera();
  });

  // À bord et à l'arrêt, la caméra se recale quand le relief arrive.
  carte.on('idle', recalerCamera);

  carte.once('load', signalerPret);

  carte.on('error', evenement => {
    if (evenement.error instanceof GPUInitializationError) {
      echouer('nonSupporte');
      return;
    }
    // Avant le fond de carte, une erreur sans source = fond introuvable (pas de
    // réseau). Une tuile manquante, elle, n'empêche pas d'utiliser la carte.
    if (!styleCharge && !evenement.sourceId) echouer('chargement');
  });

  return {
    survoler,
    pause,
    vueEnsemble,
    allerA,
    arretPrecedent,
    arretSuivant,
    definirLieux,
    changerAmbiance,
    changerPointDeVue,
    detruire,
    reperes: {
      longueurKm: parcours.longueurKm,
      // Fin de l'aller quand le retour diffère, null sinon.
      finAller:
        Number.isFinite(kmFinAller) && parcours.longueurKm > 0
          ? kmFinAller / parcours.longueurKm
          : null,
      arrets: marqueurs.map(m => ({
        part: parcours.longueurKm > 0 ? m.km / parcours.longueurKm : 0,
        retour: Boolean(m.arret.retour),
      })),
    },
  };
}

// =============================================================================
// Chargement de MapLibre et de la configuration de la carte
// (d'après services/Carte3D.service.js et le haut de carte3d.js)
// =============================================================================

// MapLibre est lourd : il n'est téléchargé qu'à la première ouverture de la
// vue 3D (import() dynamique), puis gardé pour les suivantes.
// MapLibre cherche son « worker » à côté de son propre fichier, ce qui ne
// marche plus une fois l'application assemblée par Vite : on lui donne
// l'adresse (suffixe ?url, propre à Vite). Avec un autre outil d'assemblage,
// remplacer cet import par l'adresse du fichier
// maplibre-gl/dist/maplibre-gl-worker.mjs (copié dans le dossier public).
let promesseMapLibre = null;
function chargerMapLibre() {
  if (!promesseMapLibre) {
    promesseMapLibre = Promise.all([
      import('maplibre-gl'),
      import('maplibre-gl/dist/maplibre-gl.css'),
    ])
      .then(([maplibre]) => maplibre)
      .catch(erreur => {
        // « Réessayer » retente le téléchargement.
        promesseMapLibre = null;
        throw erreur;
      });
  }
  return promesseMapLibre;
}

// Adresse de l'API serviceflotte, lue dans les variables d'environnement de
// Vite (fichier .env du projet qui utilise ce fichier ; aucune valeur n'est
// écrite ici). Vide : même adresse que la page. On peut aussi la donner au
// composant (propriété urlApi).
const URL_API_PAR_DEFAUT =
  import.meta.env?.VITE_SERVICEFLOTTE_URL ||
  import.meta.env?.VITE_API_BASE_URL_DEFAULT ||
  '';

// Configuration de la carte 3D d'une commune, donnée par l'API serviceflotte
// d'iZOTRA : GET /serviceflotte/municipalities/{id}/map-3d, réponse
// { data: configuration }. Abandon au bout de 20 secondes.
async function chargerConfigurationCarte3D(municipalityId, signal, urlApi = URL_API_PAR_DEFAUT) {
  if (!municipalityId) throw new Error('Identifiant de commune manquant');
  const arret = new AbortController();
  const abandonner = () => arret.abort();
  const minuteur = setTimeout(abandonner, 20000);
  if (signal?.aborted) abandonner();
  signal?.addEventListener('abort', abandonner);
  try {
    const base = String(urlApi || '').replace(/\/+$/, '');
    const reponse = await fetch(
      `${base}/serviceflotte/municipalities/${encodeURIComponent(municipalityId)}/map-3d`,
      { signal: arret.signal, headers: { Accept: 'application/json' } }
    );
    if (!reponse.ok) throw new Error(`Carte 3D indisponible (HTTP ${reponse.status})`);
    const { data } = await reponse.json();
    return data;
  } finally {
    clearTimeout(minuteur);
    signal?.removeEventListener('abort', abandonner);
  }
}

// Fond de carte et relief publics et gratuits, sans clé : les mêmes que ceux
// que renvoie l'API serviceflotte (OpenFreeMap et tuiles de relief Terrarium).
const STYLE_PUBLIC = 'https://tiles.openfreemap.org/styles/bright';
const RELIEF_PUBLIC = {
  type: 'raster-dem',
  tiles: ['https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'],
  encoding: 'terrarium',
  tileSize: 256,
  maxzoom: 15,
  attribution:
    '<a href="https://github.com/tilezen/joerd/blob/master/docs/attribution.md" target="_blank" rel="noopener noreferrer">Relief : Mapzen Terrain Tiles</a>',
};

// Configuration sans serveur : fond et relief publics, cadre autour des
// positions données ([latitude, longitude], comme la propriété positions).
// Usage : configuration={configurationPublique(positions)}.
export function configurationPublique(positions = []) {
  const points = versCoordonnees3D(positions);
  const terrain = { ...RELIEF_PUBLIC, tiles: [...RELIEF_PUBLIC.tiles] };
  if (points.length === 0) {
    return { styleUrl: STYLE_PUBLIC, terrain, center: [0, 0], bounds: [[-0.01, -0.01], [0.01, 0.01]] };
  }
  const [ouest, sud, est, nord] = points.reduce(
    ([o, s, e, n], [lng, lat]) => [Math.min(o, lng), Math.min(s, lat), Math.max(e, lng), Math.max(n, lat)],
    [Infinity, Infinity, -Infinity, -Infinity]
  );
  return {
    styleUrl: STYLE_PUBLIC,
    terrain,
    center: [(ouest + est) / 2, (sud + nord) / 2],
    bounds: [[ouest, sud], [est, nord]],
  };
}

// =============================================================================
// Textes (français et malgache)
// (d'après locales/fr et locales/mg)
// =============================================================================

// Mêmes clés que dans le projet d'origine. Pour une autre langue ou d'autres
// mots : propriété textes du composant, avec les mêmes clés.
export const TEXTES_VUE3D = {
  fr: {
    etudesLigne: {
      vue3d: {
        titre: 'Vue 3D du trajet',
        chargement: 'Chargement de la vue 3D…',
        survoler: 'Survoler le trajet',
        pause: 'Pause',
        reprendre: 'Reprendre',
        vueEnsemble: 'Vue d\'ensemble',
        arretNumero: 'Arrêt n° {{numero}}',
        annonceArret: 'Arrêt n° {{numero}} : {{nom}}',
        nonSupporte: 'Cet appareil ne peut pas afficher la vue 3D. Le trajet reste visible sur la carte habituelle.',
        retourCarte: 'Revenir à la carte',
        erreur: 'La vue 3D n\'a pas pu se charger. Vérifiez votre connexion Internet, puis réessayez.',
        zoomer: 'Zoomer',
        dezoomer: 'Dézoomer',
        nordEnHaut: 'Remettre le nord en haut',
        ambiance: 'Jour ou nuit',
        jour: 'Jour',
        nuit: 'Nuit',
        arretPrecedent: 'Arrêt précédent',
        arretSuivant: 'Arrêt suivant',
        progression: 'Position sur le trajet',
        position: '{{km}} km sur {{total}} km',
        positionSens: '{{km}} km sur {{total}} km ({{sens}})',
        lieuxArret_one: 'Dessert {{count}} lieu à moins de {{rayon}} m :',
        lieuxArret_other: 'Dessert {{count}} lieux à moins de {{rayon}} m :',
        aucunLieu: 'Aucun lieu des cibles à moins de {{rayon}} m.',
        etAutres_one: 'et {{count}} autre',
        etAutres_other: 'et {{count}} autres',
        desserviPar: 'Desservi par :',
        annonceLieux_one: 'Dessert {{count}} lieu : {{liste}}.',
        annonceLieux_other: 'Dessert {{count}} lieux : {{liste}}.',
        vitesse: 'Vitesse de simulation',
      },
      carte: {
        arretSansNom: 'Arrêt sans nom',
      },
      retour: {
        sensRetour: 'Retour',
        legendeAller: 'Aller',
      },
      commun: {
        fermer: 'Fermer',
        reessayer: 'Réessayer',
      },
      cibles: {
        codes: {
          ETUDIANTS: {
            libelle: 'Étudiants',
          },
          SANTE: {
            libelle: 'Santé',
          },
          MARCHE: {
            libelle: 'Marché',
          },
          EMPLOYES: {
            libelle: 'Employés',
          },
        },
      },
    },
  },
  mg: {
    etudesLigne: {
      vue3d: {
        titre: 'Fijerena 3D ny lalan-kaleha',
        chargement: 'Mampiditra ny fijerena 3D…',
        survoler: 'Araho ny lalan-kaleha',
        pause: 'Ajanony',
        reprendre: 'Tohizo',
        vueEnsemble: 'Jereo manontolo',
        arretNumero: 'Fiantsonana faha-{{numero}}',
        annonceArret: 'Fiantsonana faha-{{numero}} : {{nom}}',
        nonSupporte: 'Tsy afaka mampiseho ny fijerena 3D ity fitaovana ity. Mbola hita amin\'ny sarintany mahazatra ny lalan-kaleha.',
        retourCarte: 'Hiverina amin\'ny sarintany',
        erreur: 'Tsy tafiditra ny fijerena 3D. Hamarino ny fifandraisanao amin\'ny Internet, dia andramo indray.',
        zoomer: 'Akaikezo',
        dezoomer: 'Alaviro',
        nordEnHaut: 'Avereno any ambony ny avaratra',
        ambiance: 'Andro na alina',
        jour: 'Andro',
        nuit: 'Alina',
        arretPrecedent: 'Fiantsonana teo aloha',
        arretSuivant: 'Fiantsonana manaraka',
        progression: 'Toerana eo amin\'ny lalan-kaleha',
        position: '{{km}} km amin\'ny {{total}} km',
        positionSens: '{{km}} km amin\'ny {{total}} km ({{sens}})',
        lieuxArret_one: 'Toerana {{count}} voatatitra latsaky ny {{rayon}} m :',
        lieuxArret_other: 'Toerana {{count}} voatatitra latsaky ny {{rayon}} m :',
        aucunLieu: 'Tsy misy toerana kendrena latsaky ny {{rayon}} m.',
        etAutres_one: 'sy {{count}} hafa',
        etAutres_other: 'sy {{count}} hafa',
        desserviPar: 'Voatatitry ny fiantsonana :',
        annonceLieux_one: 'Toerana {{count}} voatatitra : {{liste}}.',
        annonceLieux_other: 'Toerana {{count}} voatatitra : {{liste}}.',
        vitesse: 'Hafainganan’ny fanoharana',
      },
      carte: {
        arretSansNom: 'Fiantsonana tsy misy anarana',
      },
      retour: {
        sensRetour: 'Fiverenana',
        legendeAller: 'Fandehanana',
      },
      commun: {
        fermer: 'Hidio',
        reessayer: 'Andramo indray',
      },
      cibles: {
        codes: {
          ETUDIANTS: {
            libelle: 'Mpianatra',
          },
          SANTE: {
            libelle: 'Fahasalamana',
          },
          MARCHE: {
            libelle: 'Tsena',
          },
          EMPLOYES: {
            libelle: 'Mpiasa',
          },
        },
      },
    },
  },
};

// Les textes de la langue demandée complètent ceux du français, comme
// i18next (langue de secours : fr) ; `textes` remplace ensuite ce qu'il faut.
const estObjet = valeur => valeur !== null && typeof valeur === 'object' && !Array.isArray(valeur);
const fusionner = (base, ajout) => {
  if (!estObjet(ajout)) return base;
  const resultat = { ...base };
  for (const [cle, valeur] of Object.entries(ajout)) {
    resultat[cle] = estObjet(valeur) && estObjet(base[cle]) ? fusionner(base[cle], valeur) : valeur;
  }
  return resultat;
};

const lireCle = (dictionnaire, cle) =>
  cle.split('.').reduce((valeur, morceau) => (estObjet(valeur) ? valeur[morceau] : undefined), dictionnaire);

const categoriePluriel = (langue, nombre) => {
  try {
    return new Intl.PluralRules(langue).select(nombre);
  } catch {
    return nombre === 1 ? 'one' : 'other';
  }
};

// t(cle, valeurs) à la manière d'i18next : {{nom}} est remplacé par
// valeurs.nom ; avec valeurs.count, la clé cle_one ou cle_other est prise
// selon la langue. Clé absente : valeurs.defaultValue, sinon la clé.
function creerTraducteur(langue = 'fr', textes = null) {
  const dictionnaire = fusionner(fusionner(TEXTES_VUE3D.fr, TEXTES_VUE3D[langue]), textes);
  return (cle, valeurs = {}) => {
    let texte;
    if (typeof valeurs.count === 'number') {
      texte = lireCle(dictionnaire, `${cle}_${categoriePluriel(langue, valeurs.count)}`);
    }
    if (typeof texte !== 'string') texte = lireCle(dictionnaire, cle);
    if (typeof texte !== 'string') {
      texte = valeurs.defaultValue !== undefined ? String(valeurs.defaultValue) : cle;
    }
    return texte.replace(/\{\{\s*(\w+)\s*\}\}/g, (morceau, nom) =>
      valeurs[nom] === undefined ? morceau : String(valeurs[nom])
    );
  };
}

// =============================================================================
// Composant exporté : Vue3DScenario
// (d'après components/etudeLigne/Vue3DScenario.jsx)
// =============================================================================

const FOCUSABLES =
  'button:not([disabled]), [href], input:not([disabled]), [tabindex]:not([tabindex="-1"])';

// Libellé du bouton de survol selon l'état : à l'arrêt, en vol, en pause.
const LIBELLES_SURVOL = {
  arret: 'etudesLigne.vue3d.survoler',
  vol: 'etudesLigne.vue3d.pause',
  pause: 'etudesLigne.vue3d.reprendre',
};

// Groupe de boutons posé sur la carte (fond blanc dans les deux thèmes).
const GROUPE_CARTE =
  'theme-fixed flex gap-1 rounded-lg bg-white p-1 shadow-md';
const boutonGroupe = actif =>
  `inline-flex min-h-[44px] items-center gap-2 rounded-md px-3 text-sm font-medium transition-colors ${
    actif ? 'bg-[#098e00] text-white' : 'text-gray-700 hover:bg-gray-100 hover:text-[#098e00]'
  }`;

const BOUTON_BASE =
  'inline-flex min-h-[44px] items-center justify-center gap-2 whitespace-nowrap rounded-lg px-3 font-medium transition-colors disabled:opacity-50 sm:flex-none sm:px-4';
const CONTOUR =
  'border border-gray-300 bg-white text-gray-900 hover:border-[#098e00] hover:bg-gray-50 hover:text-[#098e00]';
// Sur un écran étroit, les boutons à libellé s'étirent pour remplir la ligne.
const BOUTON_BARRE = `${BOUTON_BASE} flex-auto`;
const BOUTON_SECONDAIRE = `${BOUTON_BARRE} ${CONTOUR}`;
// Arrêt précédent ou suivant : pictogramme seul sur un petit écran. Sans
// arrêt de ce côté, le bouton reste à sa place et ne fait rien (il garde le
// focus, contrairement à un bouton désactivé).
const BOUTON_ARRET = `${BOUTON_BASE} flex-none ${CONTOUR} aria-disabled:cursor-not-allowed aria-disabled:opacity-50 aria-disabled:hover:border-gray-300 aria-disabled:hover:bg-white aria-disabled:hover:text-gray-900`;

// Position sur la barre du survol : de 0 à PAS_CURSEUR.
const PAS_CURSEUR = 1000;
// Flèches : 1 % du trajet ; Page précédente / suivante : 10 %.
const PAS_TOUCHES = {
  ArrowLeft: -10,
  ArrowDown: -10,
  ArrowRight: 10,
  ArrowUp: 10,
  PageDown: -100,
  PageUp: 100,
};
// Lieux nommés dans l'annonce d'un arrêt ; au-delà, « et N autres ».
const LIEUX_MAX_ANNONCE = 5;

const BOUTONS_AMBIANCE = [
  { nuit: false, Icone: Sun, libelle: 'etudesLigne.vue3d.jour' },
  { nuit: true, Icone: Moon, libelle: 'etudesLigne.vue3d.nuit' },
];

// Vue 3D d'un scénario, en plein écran : tracé, arrêts numérotés, relief et
// bâtiments, de jour ou de nuit, avec un survol du trajet dans le sens de la
// marche. La barre du bas fait avancer ou reculer le survol (glisser, flèches,
// arrêt précédent ou suivant). À chaque arrêt atteint, les lieux des cibles
// qu'il dessert apparaissent sur la carte.
// Données (détail en tête du fichier) : positions (aller), positionsRetour (retour
// s'il diffère, parcouru après l'aller, plus foncé et en tirets) et
// arrets[].position sont en [latitude, longitude] (ordre de Leaflet) ; la
// conversion vers l'ordre de MapLibre, [longitude, latitude], est faite ici
// une seule fois.
// lieux : lieux des cibles de l'étude (réponse de lieux-cible, point en
// [longitude, latitude]), null tant qu'ils ne sont pas connus ; rayonM : rayon
// de desserte de l'étude.
// La bibliothèque de carte (MapLibre) n'est téléchargée qu'à l'ouverture.
// Configuration de la carte : configuration, sinon chargerConfiguration,
// sinon l'API serviceflotte (municipalityId, urlApi). Textes : langue et
// textes. Voir l'en-tête du fichier.
const Vue3DScenario = ({
  municipalityId,
  titre,
  resume,
  positions = [],
  positionsRetour = [],
  arrets = [],
  lieux = null,
  rayonM = 400,
  couleur,
  onFermer,
  configuration = null,
  chargerConfiguration = null,
  urlApi = URL_API_PAR_DEFAUT,
  langue = 'fr',
  textes = null,
  demarrerSimulation = false,
}) => {
  // Textes traduits (voir creerTraducteur). Le parent peut recréer l'objet
  // textes à chaque rendu : la carte ne se reconstruit que s'il change
  // vraiment.
  const cleTextes = textes ? JSON.stringify(textes) : '';
  const t = useMemo(
    () => creerTraducteur(langue, cleTextes ? JSON.parse(cleTextes) : null),
    [langue, cleTextes]
  );
  // Configuration de la carte, avec la même précaution ; la fonction de
  // chargement est lue à l'ouverture.
  const cleConfiguration = configuration ? JSON.stringify(configuration) : '';
  const chargeur = useRef(chargerConfiguration);
  chargeur.current = chargerConfiguration;
  const idTitre = useId();
  const fenetre = useRef(null);
  const conteneur = useRef(null);
  const curseur = useRef(null);
  const texteKm = useRef(null);
  const carte = useRef(null);
  // Multiplicateur appliqué au pas de simulation (×0,5 à ×4).
  const [vitesse, setVitesse] = useState(1);
  const vitesseCourante = useRef(vitesse);
  vitesseCourante.current = vitesse;
  // chargement | pret | erreur | nonSupporte
  const [etat, setEtat] = useState('chargement');
  // arret | vol | pause
  const [survol, setSurvol] = useState('arret');
  const survolCourant = useRef(survol);
  const [tentative, setTentative] = useState(0);
  // Arrêt que le survol vient d'atteindre, lu par les lecteurs d'écran (son
  // nom n'est affiché que visuellement sur la carte).
  const [annonce, setAnnonce] = useState('');
  // Jour ou nuit. Une carte recréée (nouvel essai) garde le choix en cours.
  const [nuit, setNuit] = useState(false);
  const nuitCourante = useRef(nuit);
  // Longueur du trajet, arrêts et fin de l'aller, donnés par la carte (aussi
  // en référence, pour les rappels de la carte).
  const [reperes, setReperes] = useState(null);
  const reperesCourants = useRef(null);
  const longueurKm = useRef(0);
  // Arrêt précédent et suivant disponibles depuis la position du survol.
  const [voisins, setVoisins] = useState({ precedent: false, suivant: false });
  // Position du survol, de 0 à 1, et sa lecture pour les lecteurs d'écran
  // (mise à jour hors du vol, pour ne pas les inonder).
  const partCourante = useRef(0);
  const [texteCurseur, setTexteCurseur] = useState('');
  // Le survol, suspendu pendant que la personne fait glisser la barre,
  // reprend quand elle la lâche.
  const reprendreApres = useRef(false);

  const formatKm = useMemo(
    () =>
      new Intl.NumberFormat(localeNombres(langue), {
        minimumFractionDigits: 1,
        maximumFractionDigits: 1,
      }),
    [langue]
  );
  const formatKmCourant = useRef(formatKm);
  formatKmCourant.current = formatKm;

  // Le parent recrée ses tableaux à chaque rendu : la carte ne doit être
  // reconstruite que si le tracé ou les arrêts changent vraiment.
  const cle = JSON.stringify([positions, positionsRetour, arrets]);
  const donnees = useMemo(() => {
    const [points, pointsRetour, liste] = JSON.parse(cle);
    return {
      ...enchainerAllerRetour(versCoordonnees3D(points), versCoordonnees3D(pointsRetour)),
      arrets: liste
        .map(arret => ({
          ordre: arret.ordre,
          nom: arret.nom,
          retour: Boolean(arret.retour),
          coordonnees: versCoordonnees3D([arret.position])[0],
        }))
        .filter(arret => arret.coordonnees),
    };
  }, [cle]);
  const trajet = reperes?.longueurKm > 0;

  // Lieux des cibles au format de la carte. Ils arrivent souvent après
  // l'ouverture : la carte les reçoit alors sans être reconstruite.
  const cleLieux = Array.isArray(lieux)
    ? JSON.stringify(lieux.map(lieu => [lieu?.nom ?? '', lieu?.codeCible ?? '', lieu?.point ?? null]))
    : null;
  const lieuxCarte = useMemo(
    () =>
      cleLieux === null
        ? null
        : JSON.parse(cleLieux)
            .filter(([, , point]) => Array.isArray(point) && point.length >= 2)
            .map(([nom, codeCible, point]) => ({
              nom,
              codeCible,
              coordonnees: [Number(point[0]), Number(point[1])],
            })),
    [cleLieux]
  );
  const rayon = Number(rayonM) > 0 ? Number(rayonM) : 400;
  const lieuxCourants = useRef({ lieux: lieuxCarte, rayon });
  useEffect(() => {
    lieuxCourants.current = { lieux: lieuxCarte, rayon };
    carte.current?.definirLieux(lieuxCarte, rayon);
  }, [lieuxCarte, rayon]);

  // « 2,4 km sur 9,8 km (retour) » : position lue par les lecteurs d'écran.
  const textePosition = part => {
    const total = longueurKm.current;
    const finAller = reperesCourants.current?.finAller ?? null;
    const valeurs = {
      km: formatKm.format(part * total),
      total: formatKm.format(total),
    };
    if (finAller === null) return t('etudesLigne.vue3d.position', valeurs);
    return t('etudesLigne.vue3d.positionSens', {
      ...valeurs,
      sens:
        part > finAller
          ? t('etudesLigne.retour.sensRetour')
          : t('etudesLigne.retour.legendeAller'),
    });
  };
  const textePositionCourant = useRef(textePosition);
  textePositionCourant.current = textePosition;

  // Barre et distance parcourue, mises à jour à chaque image du survol sans
  // passer par React.
  const afficherPosition = part => {
    partCourante.current = part;
    if (curseur.current) {
      curseur.current.value = String(Math.round(part * PAS_CURSEUR));
    }
    if (texteKm.current) {
      texteKm.current.textContent = `${formatKmCourant.current.format(part * longueurKm.current)} km`;
    }
  };

  useEffect(() => {
    const requete = new AbortController();
    let controle = null;
    setEtat('chargement');
    setSurvol('arret');
    survolCourant.current = 'arret';
    setAnnonce('');
    setReperes(null);
    reperesCourants.current = null;
    setVoisins({ precedent: false, suivant: false });
    setTexteCurseur('');
    longueurKm.current = 0;
    afficherPosition(0);

    // Configuration donnée, chargée par l'application, ou demandée à l'API.
    const obtenirConfiguration = () => {
      if (cleConfiguration) return JSON.parse(cleConfiguration);
      if (chargeur.current) return chargeur.current(requete.signal);
      return chargerConfigurationCarte3D(municipalityId, requete.signal, urlApi);
    };

    Promise.all([
      chargerMapLibre(),
      Promise.resolve().then(obtenirConfiguration),
    ])
      .then(([maplibre, configurationCarte]) => {
        if (requete.signal.aborted || !conteneur.current) return;
        controle = creerCarte3D(maplibre, {
          conteneur: conteneur.current,
          configuration: configurationCarte,
          coordonnees: donnees.coordonnees,
          indiceFinAller: donnees.indiceFinAller,
          arrets: donnees.arrets,
          lieux: lieuxCourants.current.lieux,
          rayonM: lieuxCourants.current.rayon,
          couleur,
          nuit: nuitCourante.current,
          textes: {
            arretNumero: numero =>
              t('etudesLigne.vue3d.arretNumero', { numero }),
            arretSansNom: t('etudesLigne.carte.arretSansNom'),
            sensRetour: t('etudesLigne.retour.sensRetour'),
            cible: code =>
              t(`etudesLigne.cibles.codes.${code}.libelle`, {
                defaultValue: code || '',
              }),
            lieuxArret: (count, rayonLieux) =>
              t('etudesLigne.vue3d.lieuxArret', {
                count,
                rayon: formaterNombre(rayonLieux, 0, langue),
              }),
            aucunLieu: rayonLieux =>
              t('etudesLigne.vue3d.aucunLieu', {
                rayon: formaterNombre(rayonLieux, 0, langue),
              }),
            etAutres: count => t('etudesLigne.vue3d.etAutres', { count }),
            desserviPar: t('etudesLigne.vue3d.desserviPar'),
            controles: {
              'NavigationControl.ZoomIn': t('etudesLigne.vue3d.zoomer'),
              'NavigationControl.ZoomOut': t('etudesLigne.vue3d.dezoomer'),
              'NavigationControl.ResetBearing': t(
                'etudesLigne.vue3d.nordEnHaut'
              ),
              'Popup.Close': t('etudesLigne.commun.fermer'),
              'Map.Title': t('etudesLigne.vue3d.titre'),
            },
          },
          onPret: () => setEtat('pret'),
          lireVitesse: () => vitesseCourante.current,
          onErreur: type =>
            setEtat(type === 'nonSupporte' ? 'nonSupporte' : 'erreur'),
          onEtatSurvol: suivant => {
            survolCourant.current = suivant;
            setSurvol(suivant);
            if (suivant !== 'vol') {
              setTexteCurseur(textePositionCourant.current(partCourante.current));
            }
          },
          onProgression: afficherPosition,
          onVoisins: setVoisins,
          onArretAtteint: (arret, lieuxArret = []) => {
            const base = t('etudesLigne.vue3d.annonceArret', {
              numero: arret.ordre,
              nom: arret.nom || t('etudesLigne.carte.arretSansNom'),
            });
            const noms = lieuxArret
              .slice(0, LIEUX_MAX_ANNONCE)
              .map(lieu => lieu.nom);
            const reste = lieuxArret.length - noms.length;
            const liste =
              reste > 0
                ? `${noms.join(', ')} ${t('etudesLigne.vue3d.etAutres', { count: reste })}`
                : noms.join(', ');
            setAnnonce(
              lieuxArret.length > 0
                ? `${base}. ${t('etudesLigne.vue3d.annonceLieux', { count: lieuxArret.length, liste })}`
                : base
            );
            setTexteCurseur(textePositionCourant.current(partCourante.current));
          },
        });
        carte.current = controle;
        if (controle) {
          longueurKm.current = controle.reperes.longueurKm;
          reperesCourants.current = controle.reperes;
          setReperes(controle.reperes);
          afficherPosition(0);
          setTexteCurseur(textePositionCourant.current(0));
        }
      })
      .catch(() => {
        if (!requete.signal.aborted) setEtat('erreur');
      });

    return () => {
      requete.abort();
      controle?.detruire();
      carte.current = null;
    };
    // afficherPosition ne lit que des références.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [municipalityId, urlApi, cleConfiguration, donnees, couleur, t, tentative]);

  // onFermer change à chaque rendu du parent : on garde la dernière version
  // sans relancer l'effet ci-dessous (il déplace le focus).
  const fermer = useRef(onFermer);
  useEffect(() => {
    fermer.current = onFermer;
  });

  // Fenêtre modale : la page derrière ne défile pas, le focus reste dans la
  // vue 3D, Échap la ferme, et le focus revient ensuite au bouton d'origine.
  useEffect(() => {
    const precedent = document.activeElement;
    const defilement = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    fenetre.current?.querySelector('[data-fermer]')?.focus();

    const onKey = e => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        fermer.current();
      }
      if (e.key === 'Tab' && fenetre.current) {
        const elements = [...fenetre.current.querySelectorAll(FOCUSABLES)];
        if (elements.length === 0) return;
        const premier = elements[0];
        const dernier = elements[elements.length - 1];
        if (e.shiftKey && document.activeElement === premier) {
          e.preventDefault();
          dernier.focus();
        } else if (!e.shiftKey && document.activeElement === dernier) {
          e.preventDefault();
          premier.focus();
        }
      }
    };
    document.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('keydown', onKey, true);
      document.body.style.overflow = defilement;
      precedent?.focus?.();
    };
  }, []);

  const pret = etat === 'pret';
  const enVol = survol === 'vol';
  const commandesActives = pret && trajet;
  const basculerSurvol = () => {
    if (enVol) carte.current?.pause();
    else carte.current?.survoler();
  };
  // Ouverture directe en simulation (bouton « Simuler » de la page Lignes).
  const demarrageAuto = useRef(false);
  useEffect(() => {
    if (!commandesActives) {
      demarrageAuto.current = false;
      return;
    }
    if (!demarrerSimulation || demarrageAuto.current) return;
    demarrageAuto.current = true;
    carte.current?.survoler();
  }, [demarrerSimulation, commandesActives]);
  const changerAmbiance = versNuit => {
    nuitCourante.current = versNuit;
    setNuit(versNuit);
    carte.current?.changerAmbiance(versNuit);
  };

  // --- Barre du survol ---------------------------------------------------------

  const allerA = valeur => {
    const part = Math.min(Math.max(valeur / PAS_CURSEUR, 0), 1);
    carte.current?.allerA(part);
    setTexteCurseur(textePosition(part));
  };

  const onToucheCurseur = e => {
    const pas = PAS_TOUCHES[e.key];
    if (!pas) return;
    e.preventDefault();
    const valeur = Math.min(
      Math.max(Number(e.currentTarget.value) + pas, 0),
      PAS_CURSEUR
    );
    e.currentTarget.value = String(valeur);
    allerA(valeur);
  };

  // Glisser la barre en plein vol : le survol attend qu'on la lâche, où que
  // ce soit sur l'écran, puis repart de là.
  const onAppuiCurseur = () => {
    if (survolCourant.current !== 'vol') return;
    reprendreApres.current = true;
    carte.current?.pause();
    const fin = () => {
      document.removeEventListener('pointerup', fin, true);
      document.removeEventListener('pointercancel', fin, true);
      if (!reprendreApres.current) return;
      reprendreApres.current = false;
      carte.current?.survoler();
    };
    document.addEventListener('pointerup', fin, true);
    document.addEventListener('pointercancel', fin, true);
  };

  const teinte = couleurSure(couleur);
  const teinteRetour = couleurRetour(couleur);
  const precedentPossible = commandesActives && voisins.precedent;
  const suivantPossible = commandesActives && voisins.suivant;

  return createPortal(
    <div
      ref={fenetre}
      role="dialog"
      aria-modal="true"
      aria-labelledby={idTitre}
      style={{ margin: 0 }}
      className="fixed inset-0 z-[1100] flex flex-col bg-white"
    >
      <header className="flex items-start gap-3 border-b border-gray-200 px-4 py-3 sm:items-center sm:px-5">
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold uppercase tracking-wide text-[#098e00]">
            {t('etudesLigne.vue3d.titre')}
          </p>
          <h2
            id={idTitre}
            className="truncate text-base font-semibold text-gray-900"
          >
            {titre}
          </h2>
          {resume && <p className="text-sm text-gray-600">{resume}</p>}
        </div>
        <button
          type="button"
          data-fermer
          onClick={onFermer}
          className="inline-flex min-h-[44px] shrink-0 items-center gap-2 rounded-lg border border-gray-300 bg-white px-3 font-medium text-gray-900 transition-colors hover:border-[#098e00] hover:bg-gray-50 hover:text-[#098e00] sm:px-4"
        >
          <X size={18} aria-hidden="true" />
          {t('etudesLigne.commun.fermer')}
        </button>
      </header>

      <div className="relative min-h-0 flex-1 bg-gray-100">
        {/* Styles en ligne : la feuille de MapLibre force « position: relative »
            sur son conteneur, ce qui l'écraserait à une hauteur nulle, et lui
            impose sa police ; on garde celle de l'application. */}
        <div
          key={tentative}
          ref={conteneur}
          style={{ position: 'absolute', inset: 0, fontFamily: 'inherit' }}
          aria-hidden={!pret}
        />
        <p className="sr-only" aria-live="polite">
          {annonce}
        </p>

        {/* Jour / nuit, posé sur la carte comme ses boutons de zoom (fond
            blanc dans les deux thèmes). */}
        {pret && (
          <div className="absolute left-3 top-3 z-[5] flex flex-col items-start gap-2">
            <fieldset className={GROUPE_CARTE}>
              <legend className="sr-only">
                {t('etudesLigne.vue3d.ambiance')}
              </legend>
              {BOUTONS_AMBIANCE.map(ambiance => (
                <button
                  key={ambiance.libelle}
                  type="button"
                  aria-pressed={nuit === ambiance.nuit}
                  title={t(ambiance.libelle)}
                  onClick={() => changerAmbiance(ambiance.nuit)}
                  className={boutonGroupe(nuit === ambiance.nuit)}
                >
                  <ambiance.Icone size={18} aria-hidden="true" />
                  <span>{t(ambiance.libelle)}</span>
                </button>
              ))}
            </fieldset>
          </div>
        )}

        {etat === 'chargement' && (
          <div
            role="status"
            className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 bg-white px-6 text-center"
          >
            <Loader2
              size={32}
              className="animate-spin text-[#098e00]"
              aria-hidden="true"
            />
            <p className="text-base font-medium text-gray-800">
              {t('etudesLigne.vue3d.chargement')}
            </p>
          </div>
        )}

        {(etat === 'erreur' || etat === 'nonSupporte') && (
          <div
            role="alert"
            className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 bg-white px-6 text-center"
          >
            <span className="flex h-12 w-12 items-center justify-center rounded-full bg-amber-50 text-amber-700">
              <AlertTriangle size={24} aria-hidden="true" />
            </span>
            <p className="max-w-md text-base text-gray-800">
              {t(
                etat === 'erreur'
                  ? 'etudesLigne.vue3d.erreur'
                  : 'etudesLigne.vue3d.nonSupporte'
              )}
            </p>
            {etat === 'erreur' ? (
              <button
                type="button"
                onClick={() => setTentative(n => n + 1)}
                className="flex items-center gap-3 px-4 py-2 text-white bg-[#098e00] rounded-lg hover:bg-[#067000] transition-colors min-h-[44px]"
              >
                <RotateCcw size={16} aria-hidden="true" />
                {t('etudesLigne.commun.reessayer')}
              </button>
            ) : (
              <button
                type="button"
                onClick={onFermer}
                className="flex items-center gap-3 px-4 py-2 text-white bg-[#098e00] rounded-lg hover:bg-[#067000] transition-colors min-h-[44px]"
              >
                {t('etudesLigne.vue3d.retourCarte')}
              </button>
            )}
          </div>
        )}
      </div>

      <footer className="border-t border-gray-200 bg-white px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 sm:px-5">
        {/* Barre du survol : glisser pour avancer ou reculer. Dessous, un point
            par arrêt (cerclé pour le retour) et un trait à la fin de l'aller. */}
        <div className="flex items-center gap-3">
          <span
            ref={texteKm}
            aria-hidden="true"
            className="w-16 shrink-0 text-right text-sm tabular-nums text-gray-700"
          />
          <div className="relative min-w-0 flex-1 pb-2">
            <input
              ref={curseur}
              type="range"
              min={0}
              max={PAS_CURSEUR}
              step={1}
              defaultValue={0}
              disabled={!commandesActives}
              aria-label={t('etudesLigne.vue3d.progression')}
              aria-valuetext={texteCurseur || undefined}
              onChange={e => allerA(Number(e.target.value))}
              onKeyDown={onToucheCurseur}
              onPointerDown={onAppuiCurseur}
              className="block h-6 w-full cursor-pointer accent-[#098e00] disabled:cursor-default"
            />
            {reperes && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-2 bottom-0 h-2"
              >
                {reperes.finAller !== null && (
                  <span
                    className="absolute -top-0.5 h-3 w-0.5 -translate-x-1/2 rounded bg-gray-400"
                    style={{ left: `${reperes.finAller * 100}%` }}
                  />
                )}
                {reperes.arrets.map((repere, indice) => (
                  <span
                    // Plusieurs arrêts peuvent tomber au même endroit : la
                    // liste ne change pas tant que la carte existe.
                    key={indice}
                    className="absolute top-0 h-2 w-2 -translate-x-1/2 rounded-full"
                    style={{
                      left: `${repere.part * 100}%`,
                      ...(repere.retour
                        ? { border: `2px solid ${teinteRetour}`, background: '#ffffff' }
                        : { background: teinte }),
                    }}
                  />
                ))}
              </div>
            )}
          </div>
          <span
            aria-hidden="true"
            className="w-16 shrink-0 text-sm tabular-nums text-gray-500"
          >
            {reperes ? `${formatKm.format(reperes.longueurKm)} km` : ''}
          </span>
        </div>

        {/* Sur un écran étroit : arrêt précédent, survol et arrêt suivant sur
            une ligne, la vue d'ensemble dessous. */}
        <div className="mt-3 flex flex-wrap gap-2 sm:justify-center">
          <button
            type="button"
            onClick={() => precedentPossible && carte.current?.arretPrecedent()}
            aria-disabled={!precedentPossible}
            title={t('etudesLigne.vue3d.arretPrecedent')}
            className={BOUTON_ARRET}
          >
            <SkipBack size={18} aria-hidden="true" />
            <span className="sr-only sm:not-sr-only">
              {t('etudesLigne.vue3d.arretPrecedent')}
            </span>
          </button>
          <button
            type="button"
            onClick={basculerSurvol}
            disabled={!commandesActives}
            className={`${BOUTON_BARRE} bg-[#098e00] text-white hover:bg-[#067000]`}
          >
            {enVol ? (
              <Pause size={18} aria-hidden="true" />
            ) : (
              <Play size={18} aria-hidden="true" />
            )}
            {t(LIBELLES_SURVOL[survol])}
          </button>
          <button
            type="button"
            onClick={() => suivantPossible && carte.current?.arretSuivant()}
            aria-disabled={!suivantPossible}
            title={t('etudesLigne.vue3d.arretSuivant')}
            className={BOUTON_ARRET}
          >
            <SkipForward size={18} aria-hidden="true" />
            <span className="sr-only sm:not-sr-only">
              {t('etudesLigne.vue3d.arretSuivant')}
            </span>
          </button>
          <button
            type="button"
            onClick={() => carte.current?.vueEnsemble()}
            disabled={!pret}
            className={BOUTON_SECONDAIRE}
          >
            <Maximize size={18} aria-hidden="true" />
            {t('etudesLigne.vue3d.vueEnsemble')}
          </button>
          <label className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-gray-300 bg-white px-3 text-sm font-medium text-gray-700">
            <span>{t('etudesLigne.vue3d.vitesse')}</span>
            <select
              value={vitesse}
              onChange={event => setVitesse(Number(event.target.value))}
              aria-label={t('etudesLigne.vue3d.vitesse')}
              className="bg-transparent font-semibold text-gray-900 focus:outline-none"
            >
              {[0.5, 1, 2, 4].map(valeur => (
                <option key={valeur} value={valeur}>
                  ×{valeur}
                </option>
              ))}
            </select>
          </label>
        </div>
      </footer>
    </div>,
    document.body
  );
};

export { Vue3DScenario };
export default Vue3DScenario;
