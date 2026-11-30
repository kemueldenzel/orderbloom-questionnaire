/* ============================================================================
   QUESTIONS — the whole questionnaire lives here.

   Every screen is one object. Add, remove or reorder freely: progress,
   counts and the time estimate are all worked out at runtime.

   type:      'welcome' | 'statement' | 'text' | 'longtext' | 'choice'
              | 'multi' | 'group' | 'files' | 'submit'
   num:       the question's number in OrderBloom's docs/questions-fr.txt
              (01 to 30), plus a letter when one question is split across
              several screens. The e-mail labels each answer with it.
   section:   shown above the question (and in the top bar on wide screens)
   title:     the question (HTML allowed)
   desc:      a short line under the question
   help:      examples, or a request to send something on WhatsApp
   options:   strings, or { value, label, hint } for single choice
   variant:   'list' draws a multi-select as stacked cards (for long options)
   exclusive: options that untick everything else ("Non, jamais", "Rien")
   allowOther:adds an "Autre" option that opens a free-text field
   showIf:    (answers) => boolean, for follow-up screens
   weight:    minutes the screen usually takes (feeds the time estimate)

   Every question is optional, so none is marked `required`.
   Write French with ordinary spaces before ? ! : ; — the engine swaps in
   narrow no-break spaces so a lone "?" never wraps onto its own line.
   ==========================================================================*/

const SCREENS = [

  /* ------------------------------------------------------------------ */
  {
    type: 'welcome',
    eyebrow: 'Questions pour ton appli',
    title: 'Une appli faite pour<br>ta façon de vendre.',
    body: [
      'Je prépare une appli pour t’aider à suivre tes ventes Yves Rocher, Stanhome… : tes commandes, ton stock, ce que les clients te doivent et ce que tu gagnes vraiment.',
      'Ces questions me servent à la faire coller à ta façon de travailler.'
    ],
    influencesTitle: 'Tes réponses vont m’aider à préparer',
    influences: ['le suivi des commandes', 'le suivi du stock', 'les paiements des clients', 'le calcul du bénéfice', 'les écrans de l’appli', 'ce qui sera prêt en premier'],
    closing: [
      'Il n’y a pas de bonne ou de mauvaise réponse. Quelques mots suffisent, et tu peux passer une question si tu ne sais pas.',
      'Les exemples récents (« la dernière fois… ») m’aident beaucoup. Pas besoin de donner les noms de tes clients : écris simplement « une cliente ».'
    ],
    tip: 'Astuce : pour les réponses longues, touche le micro de ton clavier et parle au lieu d’écrire.',
    cta: 'Commencer'
  },

  /* ================= 1. AUJOURD’HUI (questions 1 à 4) =============== */
  {
    id: 'q1_outils', num: '01a', section: 'Aujourd’hui', type: 'multi', allowOther: true, weight: 0.4,
    title: 'Aujourd’hui, où notes-tu tes commandes, ton stock et ce que les clients te doivent ?',
    desc: 'Choisis tout ce que tu utilises.',
    options: ['Dans un cahier', 'Sur Excel', 'Dans les notes du téléphone', 'Dans WhatsApp', 'De tête']
  },
  {
    id: 'q1_probleme', num: '01b', section: 'Aujourd’hui', type: 'longtext', weight: 1.5,
    title: 'Qu’est-ce qui te pose le plus de problèmes ?',
    desc: 'Si tu peux, raconte la dernière fois que ça s’est mal passé.',
    help: 'Par exemple : une commande oubliée, une erreur dans l’argent, un client qui dit avoir déjà payé…',
    placeholder: 'La dernière fois…'
  },
  {
    id: 'q2_volume', num: '02', section: 'Aujourd’hui', type: 'group', weight: 0.5,
    title: 'À peu près, combien de clients et de commandes ?',
    desc: 'Une idée suffit.',
    fields: [
      { id: 'clients', type: 'choice', label: 'Combien de clients as-tu ?', options: ['Moins de 10', '10 à 30', '30 à 60', 'Plus de 60'] },
      { id: 'commandes', type: 'choice', label: 'Combien de commandes de clients par mois ?', options: ['Moins de 5', '5 à 15', '15 à 30', 'Plus de 30'] }
    ]
  },
  {
    id: 'q3_vente', num: '03', section: 'Aujourd’hui', type: 'multi', allowOther: true, weight: 0.4,
    title: 'Comment vends-tu, surtout ?',
    desc: 'Choisis tout ce qui compte vraiment.',
    options: ['En montrant le catalogue', 'Sur WhatsApp', 'Au travail', 'En réunion chez une cliente', 'Sur Facebook ou Instagram']
  },
  {
    id: 'q4_marques', num: '04a', section: 'Aujourd’hui', type: 'multi', allowOther: true, weight: 0.3,
    title: 'Avec quelles marques travailles-tu ?',
    options: ['Yves Rocher', 'Stanhome']
  },
  {
    id: 'q4_separees', num: '04b', section: 'Aujourd’hui', type: 'choice', weight: 0.25,
    // Skipped when exactly one named brand is ticked
    showIf: a => !(Array.isArray(a.q4_marques) && a.q4_marques.length === 1 && a.q4_marques[0] !== 'Autre'),
    title: 'Passes-tu une commande séparée pour chaque marque ?',
    options: ['Oui, une commande par marque', 'Non, tout dans la même commande', 'Ça dépend']
  },

  /* ------------------------------------------------------------------ */
  {
    type: 'statement', section: 'Commandes à la société',
    eyebrow: 'Merci !',
    title: 'Parlons de tes commandes à la société.',
    body: 'Comment tu commandes, quand tu paies, et ce qui arrive (ou pas) dans le colis.'
  },

  /* ================= 2. COMMANDES À LA SOCIÉTÉ (5 à 10) ============= */
  {
    id: 'q5_facon', num: '05a', section: 'Commandes à la société', type: 'choice', weight: 0.25,
    title: 'Quand tu commandes à la société, tu fais plutôt…',
    options: [
      'Une commande pour chaque client',
      { value: 'Une seule commande pour plusieurs clients (et pour mon stock)', label: 'Une seule commande pour plusieurs clients', hint: 'et pour ton stock' },
      'Ça dépend'
    ]
  },
  {
    id: 'q5_comment', num: '05b', section: 'Commandes à la société', type: 'multi', allowOther: true, weight: 0.3,
    title: 'Et comment passes-tu la commande ?',
    options: ['Sur le site internet', 'Sur l’appli de la société', 'Sur papier', 'Par une responsable']
  },
  {
    id: 'q6_limite', num: '06a', section: 'Commandes à la société', type: 'choice', weight: 0.25,
    title: 'Y a-t-il des dates limites pour commander ?',
    desc: 'Par exemple : une seule commande par mois.',
    options: ['Oui', 'Non', 'Je ne sais pas']
  },
  {
    id: 'q6_limite_detail', num: '06b', section: 'Commandes à la société', type: 'text', weight: 0.4,
    showIf: a => a.q6_limite === 'Oui',
    title: 'Lesquelles ?',
    placeholder: 'Par exemple : avant le 10 de chaque mois'
  },
  {
    id: 'q6_delai', num: '06c', section: 'Commandes à la société', type: 'choice', weight: 0.25,
    title: 'Combien de temps entre ta commande et la livraison ?',
    options: ['Moins d’une semaine', '1 à 2 semaines', 'Plus de 2 semaines', 'Ça varie']
  },
  {
    id: 'q7_frais', num: '07a', section: 'Commandes à la société', type: 'text', weight: 0.5,
    title: 'Combien paies-tu de frais de livraison ?',
    desc: 'Sont-ils offerts à partir d’un certain montant ?',
    placeholder: 'Le montant, et quand c’est offert'
  },
  {
    id: 'q7_clients', num: '07b', section: 'Commandes à la société', type: 'choice', weight: 0.25,
    title: 'Fais-tu payer ces frais de livraison aux clients ?',
    options: ['Oui, toujours', 'Parfois', 'Non, jamais']
  },
  {
    id: 'q8_quand', num: '08a', section: 'Commandes à la société', type: 'choice', weight: 0.25,
    title: 'Quand paies-tu la société ?',
    options: ['Au moment de la commande', 'À la livraison', 'Plus tard']
  },
  {
    id: 'q8_plus_tard', num: '08b', section: 'Commandes à la société', type: 'text', weight: 0.4,
    showIf: a => a.q8_quand === 'Plus tard',
    title: 'Plus tard : quand, exactement ?',
    placeholder: 'Par exemple : 30 jours après la livraison'
  },
  {
    id: 'q9_documents', num: '09', section: 'Commandes à la société', type: 'multi', allowOther: true, weight: 0.4,
    title: 'Que reçois-tu de la société après une commande ?',
    desc: 'Choisis tout ce que tu reçois.',
    help: '📷 Si tu peux, envoie-moi un exemple sur WhatsApp, en photo ou en fichier. Tu peux cacher ton nom et ton adresse.',
    options: ['Une facture papier', 'Un e-mail', 'Un PDF', 'Rien'],
    exclusive: ['Rien']
  },
  {
    id: 'q10_problemes', num: '10a', section: 'Commandes à la société', type: 'multi', weight: 0.4,
    title: 'Ces derniers mois, est-il arrivé qu’un produit commandé…',
    desc: 'Choisis tout ce qui est arrivé.',
    options: ['manque dans le colis', 'arrive abîmé', 'soit remplacé par un autre', 'Non, ce n’est jamais arrivé'],
    exclusive: ['Non, ce n’est jamais arrivé']
  },
  {
    id: 'q10_renvoi', num: '10b', section: 'Commandes à la société', type: 'choice', weight: 0.25,
    title: 'Peux-tu renvoyer des produits à la société ?',
    options: ['Oui', 'Non', 'Je ne sais pas']
  },
  {
    id: 'q10_remboursement', num: '10c', section: 'Commandes à la société', type: 'multi', allowOther: true, weight: 0.3,
    showIf: a => a.q10_renvoi === 'Oui',
    title: 'Et comment es-tu remboursée ?',
    options: ['En argent', 'Par un avoir', 'Par un échange']
  },

  /* ------------------------------------------------------------------ */
  {
    type: 'statement', section: 'Ton stock',
    eyebrow: 'Super',
    title: 'Maintenant, ton stock.',
    body: 'Les produits que tu achètes à l’avance pour les revendre, et ceux qui sortent sans être vendus.'
  },

  /* ================= 3. TON STOCK (11 à 14) ======================== */
  {
    id: 'q11_stock', num: '11', section: 'Ton stock', type: 'choice', weight: 0.3,
    title: 'Achètes-tu des produits à l’avance pour les revendre ?',
    desc: 'Si oui, quelle part de tes ventes vient de ce stock ?',
    options: [
      { value: 'Pas de stock', label: 'Non, je n’ai pas de stock' },
      { value: 'Presque rien', label: 'Oui, mais presque rien ne vient du stock' },
      { value: 'Environ la moitié', label: 'Environ la moitié de mes ventes' },
      { value: 'Presque tout', label: 'Presque tout vient du stock' }
    ]
  },
  {
    id: 'q12_difference', num: '12a', section: 'Ton stock', type: 'choice', weight: 0.25,
    showIf: a => a.q11_stock !== 'Pas de stock',
    title: 'Quand tu vends un produit de ton stock, est-ce que quelque chose change par rapport à une commande pour un client ?',
    desc: 'Le prix, le paiement, autre chose ?',
    options: ['Non, rien ne change', 'Oui']
  },
  {
    id: 'q12_quoi', num: '12b', section: 'Ton stock', type: 'text', weight: 0.4,
    showIf: a => a.q11_stock !== 'Pas de stock' && a.q12_difference === 'Oui',
    title: 'Qu’est-ce qui change ?',
    placeholder: 'Par exemple : le client paie tout de suite'
  },
  {
    id: 'q13_sorties', num: '13', section: 'Ton stock', type: 'multi', allowOther: true, weight: 0.4,
    showIf: a => a.q11_stock !== 'Pas de stock',
    title: 'Des produits sortent-ils de ton stock sans être vendus ?',
    desc: 'Choisis tout ce qui arrive.',
    options: ['Échantillons', 'Cadeaux aux clients', 'Produits abîmés', 'Produits périmés', 'Pour moi ou ma famille', 'Non, jamais'],
    exclusive: ['Non, jamais']
  },
  {
    id: 'q14_annulation', num: '14', section: 'Ton stock', type: 'longtext', weight: 1.2,
    title: 'Que se passe-t-il quand un client annule une commande ou te rend un produit ?',
    desc: 'Raconte la dernière fois que c’est arrivé.',
    placeholder: 'La dernière fois, une cliente…'
  },

  /* ------------------------------------------------------------------ */
  {
    type: 'statement', section: 'Paiements des clients',
    eyebrow: 'Tu avances bien',
    title: 'L’argent que les clients te doivent.',
    body: 'C’est souvent là qu’une appli aide le plus. Quelques questions rapides.'
  },

  /* ================= 4. PAIEMENTS DES CLIENTS (15 à 18) ============= */
  {
    id: 'q15_moyens', num: '15', section: 'Paiements des clients', type: 'multi', allowOther: true, weight: 0.3,
    title: 'Comment les clients te paient-ils ?',
    desc: 'Choisis tout ce qui arrive.',
    options: ['Espèces', 'Virement', 'Paiement par téléphone', 'Chèque']
  },
  {
    id: 'q16_versements', num: '16', section: 'Paiements des clients', type: 'multi', variant: 'list', weight: 0.4,
    title: 'Quand un client te donne de l’argent, c’est plutôt…',
    desc: 'Plusieurs réponses possibles.',
    options: [
      'Le paiement complet d’une commande',
      'Une partie d’une commande (il paie en plusieurs fois)',
      'Une somme sur tout ce qu’il te doit, sans préciser la commande',
      'Une avance, avant que tu passes la commande'
    ]
  },
  {
    id: 'q17_delais', num: '17', section: 'Paiements des clients', type: 'group', weight: 0.5,
    title: 'Et pour les délais de paiement ?',
    fields: [
      { id: 'date', type: 'choice', label: 'Fixes-tu une date de paiement avec tes clients ?', options: ['Oui, toujours', 'Parfois', 'Non'] },
      { id: 'duree', type: 'choice', label: 'En général, ils paient au bout de…', options: ['Moins d’une semaine', '1 à 4 semaines', '1 à 3 mois', 'Plus de 3 mois'] }
    ]
  },
  {
    id: 'q18_relance', num: '18a', section: 'Paiements des clients', type: 'multi', allowOther: true, weight: 0.3,
    title: 'Comment relances-tu un client qui tarde à payer ?',
    options: ['Par WhatsApp', 'Par un appel', 'En personne', 'Je ne relance pas'],
    exclusive: ['Je ne relance pas']
  },
  {
    id: 'q18_dettes', num: '18b', section: 'Paiements des clients', type: 'choice', weight: 0.25,
    title: 'As-tu des dettes qui ne seront sans doute jamais payées ?',
    desc: 'Pas besoin de donner de noms.',
    options: ['Oui', 'Non', 'Je ne sais pas']
  },
  {
    id: 'q18_montant', num: '18c', section: 'Paiements des clients', type: 'text', weight: 0.3,
    showIf: a => a.q18_dettes === 'Oui',
    title: 'À peu près combien, au total ?',
    placeholder: 'Un montant, même approximatif'
  },

  /* ------------------------------------------------------------------ */
  {
    type: 'statement', section: 'Prix et primes',
    eyebrow: 'À mi-chemin',
    title: 'Tes prix, et ce que la société te donne en plus.',
    body: 'Pour que l’appli calcule ton vrai bénéfice.'
  },

  /* ================= 5. PRIX ET PRIMES (19 à 21) =================== */
  {
    id: 'q19_prix', num: '19a', section: 'Prix et primes', type: 'choice', weight: 0.3,
    title: 'Comment connais-tu ton prix d’achat ?',
    options: [
      { value: 'Une remise fixe sur le prix du catalogue', label: 'Une remise fixe sur le prix du catalogue', hint: 'par exemple 30 % de moins' },
      'Un prix écrit pour chaque produit',
      { value: 'Je ne sais pas', label: 'Je ne sais pas trop' }
    ]
  },
  {
    id: 'q19_pourcentage', num: '19b', section: 'Prix et primes', type: 'text', weight: 0.3,
    showIf: a => a.q19_prix === 'Une remise fixe sur le prix du catalogue',
    title: 'Une remise de combien de % ?',
    placeholder: 'Par exemple : 30 %'
  },
  {
    id: 'q19_variation', num: '19c', section: 'Prix et primes', type: 'multi', allowOther: true, weight: 0.3,
    title: 'Ton prix d’achat change-t-il selon…',
    desc: 'Choisis tout ce qui joue.',
    options: ['la marque', 'le produit', 'les promotions', 'Non, il ne change pas'],
    exclusive: ['Non, il ne change pas']
  },
  {
    id: 'q20_prix_vente', num: '20', section: 'Prix et primes', type: 'multi', variant: 'list', allowOther: true, weight: 0.4,
    title: 'Vends-tu parfois moins cher ou plus cher que le prix du catalogue ?',
    desc: 'Plusieurs réponses possibles.',
    options: ['Non, toujours le prix du catalogue', 'Moins cher pendant une promotion', 'Un prix d’ami (famille, amis)', 'J’arrondis le prix', 'Plus cher'],
    exclusive: ['Non, toujours le prix du catalogue']
  },
  {
    id: 'q21_avantages', num: '21a', section: 'Prix et primes', type: 'multi', allowOther: true, weight: 0.4,
    title: 'La société te donne-t-elle quelque chose en plus ?',
    desc: 'Primes, commissions, points, cadeaux… Choisis tout ce que tu reçois.',
    options: ['Des primes', 'Une commission sur mes ventes', 'Une commission sur mon équipe', 'Des points', 'Des bons d’achat', 'Des cadeaux pour moi', 'Des cadeaux à offrir aux clients', 'Rien de tout ça'],
    exclusive: ['Rien de tout ça']
  },
  {
    id: 'q21_dernier', num: '21b', section: 'Prix et primes', type: 'longtext', weight: 1.0,
    showIf: a => Array.isArray(a.q21_avantages) && a.q21_avantages.some(v => v !== 'Rien de tout ça'),
    title: 'Raconte la dernière fois : qu’as-tu reçu, combien, et quand ?',
    desc: 'Sous quelle forme : de l’argent, des produits, une réduction sur la prochaine commande ?',
    placeholder: 'Le mois dernier, j’ai reçu…'
  },
  {
    id: 'q21_rythme', num: '21c', section: 'Prix et primes', type: 'choice', weight: 0.25,
    showIf: a => Array.isArray(a.q21_avantages) && a.q21_avantages.some(v => v !== 'Rien de tout ça'),
    title: 'À quel rythme reçois-tu ces avantages ?',
    options: ['Chaque mois', 'Tous les 3 mois', 'Une ou deux fois par an', 'Ça varie']
  },

  /* ------------------------------------------------------------------ */
  {
    type: 'statement', section: 'Dépenses et bénéfice',
    eyebrow: 'Bravo',
    title: 'Ce que tu dépenses, et ce que tu gagnes.',
    body: 'Encore quelques questions rapides, puis on parle de tes clients.'
  },

  /* ================= 6. DÉPENSES ET BÉNÉFICE (22 à 24) ============== */
  {
    id: 'q22_depenses', num: '22', section: 'Dépenses et bénéfice', type: 'multi', allowOther: true, weight: 0.4,
    title: 'Quelles dépenses as-tu pour cette activité ?',
    desc: 'Choisis tout ce que tu paies.',
    options: ['Livraison', 'Transport', 'Sacs', 'Catalogues', 'Crédit téléphone']
  },
  {
    id: 'q23_gain', num: '23a', section: 'Dépenses et bénéfice', type: 'choice', weight: 0.25,
    title: 'Sais-tu aujourd’hui combien tu gagnes vraiment par mois ?',
    options: ['Oui, précisément', 'À peu près', 'Non, pas vraiment']
  },
  {
    id: 'q23_voir', num: '23b', section: 'Dépenses et bénéfice', type: 'multi', allowOther: true, weight: 0.4,
    title: 'Qu’aimerais-tu voir chaque mois, d’un coup d’œil ?',
    desc: 'Choisis ce qui t’aiderait le plus.',
    options: ['Mes ventes', 'Mon bénéfice', 'Qui me doit combien', 'Les produits les plus vendus', 'Mes dépenses', 'Mon stock']
  },
  {
    id: 'q24_declarer', num: '24a', section: 'Dépenses et bénéfice', type: 'choice', weight: 0.25,
    title: 'Dois-tu déclarer tes ventes ou tes gains quelque part ?',
    desc: 'Aux impôts, ou ailleurs.',
    options: ['Oui', 'Non', 'Je ne sais pas']
  },
  {
    id: 'q24_chiffres', num: '24b', section: 'Dépenses et bénéfice', type: 'text', weight: 0.4,
    showIf: a => a.q24_declarer === 'Oui',
    title: 'Où, et quels chiffres te demande-t-on ?',
    placeholder: 'Par exemple : le total des ventes de l’année'
  },

  /* ------------------------------------------------------------------ */
  {
    type: 'statement', section: 'Tes clients',
    eyebrow: 'Presque fini',
    title: 'Tes clients, et la liste des prix.',
    body: 'Quatre questions rapides.'
  },

  /* ================= 7. TES CLIENTS (25) ET LA LISTE DES PRIX (26) == */
  {
    id: 'q25_infos', num: '25a', section: 'Tes clients', type: 'multi', allowOther: true, weight: 0.3,
    title: 'Que notes-tu sur chaque client ?',
    options: ['Le nom', 'Le téléphone', 'L’adresse', 'Rien'],
    exclusive: ['Rien']
  },
  {
    id: 'q25_whatsapp', num: '25b', section: 'Tes clients', type: 'choice', weight: 0.25,
    title: 'Tes clients ont-ils tous WhatsApp ?',
    options: ['Oui, tous', 'Presque tous', 'Pas vraiment']
  },
  {
    id: 'q26_format', num: '26a', section: 'Liste des prix', type: 'multi', allowOther: true, weight: 0.3,
    title: 'Comment reçois-tu la liste des prix chaque mois ?',
    options: ['En PDF', 'En fichier Excel', 'Sur le site', 'Sur papier']
  },
  {
    id: 'q26_codes', num: '26b', section: 'Liste des prix', type: 'choice', weight: 0.25,
    title: 'Chaque produit a-t-il un code (une référence) ?',
    help: '📷 Si tu peux, envoie-moi la dernière liste des prix sur WhatsApp, en photo ou en fichier.',
    options: ['Oui', 'Non', 'Je ne sais pas']
  },

  /* ------------------------------------------------------------------ */
  {
    type: 'statement', section: 'L’appli',
    eyebrow: 'Dernière partie',
    title: 'Et enfin, l’appli elle-même.',
    body: 'Qui l’utilisera, ce qu’il faudra y mettre le premier jour, et sur quel téléphone.'
  },

  /* ================= 8. L’APPLI (27 à 30) ========================== */
  {
    id: 'q27_qui', num: '27a', section: 'L’appli', type: 'text', weight: 0.4,
    title: 'Qui sera la deuxième personne à utiliser l’appli ?',
    desc: 'Son lien avec toi suffit.',
    placeholder: 'Par exemple : ma fille, une amie qui vend avec moi'
  },
  {
    id: 'q27_partage', num: '27b', section: 'L’appli', type: 'choice', weight: 0.25,
    title: 'Partagez-vous les mêmes clients, le même stock et le même argent ?',
    options: ['Oui, tout est en commun', 'Non, chacun a les siens', 'Un peu des deux']
  },
  {
    id: 'q27_droits', num: '27c', section: 'L’appli', type: 'longtext', weight: 0.8,
    title: 'Et cette deuxième personne, que doit-elle pouvoir voir ou modifier ?',
    desc: 'Tout, ou seulement une partie ?',
    placeholder: 'Elle doit pouvoir…'
  },
  {
    id: 'q28_en_cours', num: '28', section: 'L’appli', type: 'group', weight: 0.6,
    title: 'Le jour où on commencera, qu’y aura-t-il en cours ?',
    desc: 'C’est ce qu’il faudra mettre dans l’appli le premier jour. Une idée suffit.',
    fields: [
      { id: 'dettes', type: 'choice', label: 'Clients qui te doivent de l’argent', options: ['Aucun', '1 à 5', '6 à 15', 'Plus de 15'] },
      { id: 'stock', type: 'choice', label: 'Produits en stock', options: ['Aucun', 'Moins de 20', '20 à 100', 'Plus de 100'] },
      { id: 'commandes', type: 'choice', label: 'Commandes pas encore livrées', options: ['Aucune', '1 ou 2', '3 à 5', 'Plus de 5'] }
    ]
  },
  {
    id: 'q29_pays', num: '29', section: 'L’appli', type: 'group', weight: 0.5,
    title: 'Où vends-tu, et en quelle monnaie ?',
    fields: [
      { id: 'pays', type: 'text', label: 'Pays', placeholder: 'Le pays où tu vends' },
      { id: 'monnaie', type: 'text', label: 'Monnaie', placeholder: 'Par exemple : euro' },
      { id: 'langue', type: 'choice', label: 'L’appli doit-elle être en français ?', options: ['Oui', 'Français et une autre langue', 'Une autre langue'] }
    ]
  },
  {
    id: 'q30_appareils', num: '30', section: 'L’appli', type: 'group', weight: 0.5,
    title: 'Et côté téléphone et internet ?',
    fields: [
      { id: 'internet', type: 'choice', label: 'Là où tu vends (chez les clients, au travail…), as-tu toujours internet sur ton téléphone ?', options: ['Oui, toujours', 'Pas toujours', 'Rarement'] },
      { id: 'telephone', type: 'choice', label: 'Ton téléphone est…', options: ['Un Android', 'Un iPhone', 'Je ne sais pas'] },
      { id: 'ordinateur', type: 'choice', label: 'As-tu un ordinateur ?', options: ['Oui', 'Non', 'Une tablette seulement'] }
    ]
  },
  {
    id: 'q31_autre', num: '31', section: 'L’appli', type: 'longtext', weight: 0.6,
    title: 'Veux-tu ajouter quelque chose ?',
    desc: 'Tout ce qui te passe par la tête et que je n’ai pas demandé.',
    placeholder: 'Une dernière chose…'
  },

  /* ------------------------------------------------------------------ */
  {
    type: 'submit',
    title: 'C’est tout !',
    body: 'Merci beaucoup pour ton temps. Je vais tout lire avec attention avant de construire quoi que ce soit.',
    note: 'Tu peux encore revenir en arrière pour changer une réponse avant d’envoyer.',
    success: {
      title: 'Merci !',
      body: [
        'J’ai bien reçu tes réponses.',
        'Si tu peux, envoie-moi aussi sur WhatsApp la photo d’une facture de la société et la dernière liste des prix.',
        'Je te recontacte s’il me manque quelque chose.'
      ],
      meta: 'OrderBloom'
    }
  }
];
