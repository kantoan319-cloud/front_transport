import { useApp } from './components'

type Section = { title: string; items: string[] }

const FR: { intro: string; sections: Section[]; updated: string } = {
  intro:
    'Cette plateforme est éditée par la Commune Urbaine d’Antsirabe pour la gestion et le contrôle des bus. Voici quelles données sont traitées et pourquoi.',
  sections: [
    {
      title: 'Données traitées',
      items: [
        'Véhicules : immatriculation, type, ligne, coopérative, photos, licence et attestations.',
        'Propriétaires : nom, téléphone, adresse et pièces fournies pour la licence.',
        'Agents et conducteurs : nom, fonction, matricule, téléphone, permis et photos.',
        'Signalements : description, photo éventuelle et position GPS transmise au moment de l’envoi.',
        'Comptes agents : nom, e-mail, téléphone, CIN et rôle (contrôleur ou administrateur).',
      ],
    },
    {
      title: 'Pourquoi ces données',
      items: [
        'Vérifier qu’un bus possède une licence valide avant sa mise en circulation.',
        'Permettre aux contrôleurs d’enregistrer les scans et les infractions.',
        'Traiter les signalements des citoyens et en suivre le dossier.',
        'Gérer les coopératives, les lignes et les paiements de licence.',
      ],
    },
    {
      title: 'Qui peut les consulter',
      items: [
        'Le public voit la plaque, le nom du propriétaire, la coopérative et l’état de la licence.',
        'Les agents habilités voient la fiche complète selon leur rôle.',
        'Les coopératives voient les véhicules qui leur sont rattachés.',
      ],
    },
    {
      title: 'Position GPS',
      items: [
        'La position n’est demandée que lorsque vous signalez un problème ou utilisez la carte.',
        'Aucun suivi continu de votre déplacement n’est effectué.',
      ],
    },
    {
      title: 'Cookies et stockage local',
      items: [
        'Un cookie de session maintient votre connexion pendant que vous utilisez la plateforme.',
        'La langue, le thème et la taille du texte sont mémorisés dans votre navigateur.',
        'Aucune publicité ni traceur tiers n’est utilisé.',
      ],
    },
    {
      title: 'Conservation et droits',
      items: [
        'Les données sont conservées le temps nécessaire au suivi des dossiers et aux obligations légales.',
        'Vous pouvez demander l’accès, la rectification ou la suppression de vos données auprès du service transport de la Commune Urbaine d’Antsirabe, dans les limites prévues par la loi.',
      ],
    },
  ],
  updated: 'Dernière mise à jour : décembre 2026.',
}

const MG: { intro: string; sections: Section[]; updated: string } = {
  intro:
    'Ity sehatra ity dia tantanan’ny Tanànan’Antsirabe ho fitantanana sy fanaraha-maso ny bus. Ireto ny angona voatahiry sy ny antony.',
  sections: [
    {
      title: 'Angona voatahiry',
      items: [
        'Fiara : laharam-piara, karazana, tsipika, fikambanana, sary, fahazoan-dàlana sy attestation.',
        'Tompony : anarana, finday, adiresy ary antontan-taratasy nomen’ny fahazoan-dàlana.',
        'Mpiasa sy mpamily : anarana, asa, matricule, finday, permis sy sary.',
        'Tatitra : famaritana, sary raha misy ary toerana GPS nalefa tamin’ny fandefasana.',
        'Kaonty mpiasa : anarana, mailaka, finday, CIN ary andraikitra (mpanara-maso na mpitantana).',
      ],
    },
    {
      title: 'Anton’ny fanangonana',
      items: [
        'Hanamarina fa manana fahazoan-dàlana mbola manan-kery ny bus alohan’ny hivezany.',
        'Hamela ny mpanara-maso handrakitra ny scan sy ny fandikan-dalàna.',
        'Hikarakarana ny tatitry ny olom-pirenena sy hanarahana ny raharaha.',
        'Hitondra ny fikambanana, ny tsipika ary ny fandoavana fahazoan-dàlana.',
      ],
    },
    {
      title: 'Iza no mahita azy',
      items: [
        'Ny besinimaro dia mahita ny laharam-piara, anaran’ny tompony, fikambanana ary toetry ny fahazoan-dàlana.',
        'Ny mpiasa mahazo alalana dia mahita ny antsipiriany rehetra araka ny andraikiny.',
        'Ny fikambanana dia mahita ny fiara mifandray aminy.',
      ],
    },
    {
      title: 'Toerana GPS',
      items: [
        'Angatahina ny toerana rehefa mitatitra olana na mampiasa ny sarintany ianao.',
        'Tsy misy fanarahana mitohy ny fihetsikao.',
      ],
    },
    {
      title: 'Cookies sy fitehirizana an-toerana',
      items: [
        'Misy cookie fivoriana mitazona ny fidiranao mandritra ny fampiasana.',
        'Ny fiteny, ny loko sy ny haben’ny soratra dia tehirizina ao amin’ny navigateur.',
        'Tsy misy dokam-barotra na mpandraharaha fahatelo manaraka anao.',
      ],
    },
    {
      title: 'Fitehirizana sy zon’ny olona',
      items: [
        'Tehirizina mandritra ny fotoana ilaina amin’ny fanarahana ny raharaha sy ny adidy ara-dalàna ny angona.',
        'Afaka mangataka hijery, hanitsy na hamafa ny angonao amin’ny sampan-draharahan’ny fitaterana ao amin’ny Tanànan’Antsirabe ianao, araka ny lalàna.',
      ],
    },
  ],
  updated: 'Fanavaozana farany : Desambra 2026.',
}

export function PrivacyPage() {
  const { t, lang, navigate } = useApp()
  const content = lang === 'mg' ? MG : FR
  return (
    <div style={{ maxWidth: 820, margin: '0 auto' }}>
      <span className="iz-eyebrow">{t('legal.title')}</span>
      <h1 style={{ fontSize: '1.6rem', margin: '6px 0 10px' }}>{t('legal.title')}</h1>
      <p className="iz-muted">{content.intro}</p>
      {content.sections.map((section) => (
        <section className="iz-card" key={section.title} style={{ marginTop: 14 }}>
          <h2 style={{ fontSize: '1rem', marginBottom: 8 }}>{section.title}</h2>
          <ul style={{ margin: 0, paddingLeft: 18, display: 'grid', gap: 6 }}>
            {section.items.map((item) => <li key={item} className="iz-small">{item}</li>)}
          </ul>
        </section>
      ))}
      <div className="iz-flex iz-wrap" style={{ marginTop: 18, justifyContent: 'space-between' }}>
        <span className="iz-small iz-muted">{content.updated}</span>
        <button type="button" className="iz-btn iz-btn-outline iz-btn-sm" onClick={() => navigate('/')}>
          {t('notFound.home')}
        </button>
      </div>
    </div>
  )
}
