// Les blocs qu'on peut poser : leur nom, leur couleur et à quoi ils servent. Leurs formes sont dans erekir.js.
export const M = {
  message: { nom: 'Message', c: 'b', aide: 'Tu écris à Claude. C’est un des deux départs du circuit.' },
  issue: { nom: 'Issue GitHub', c: 'g', aide: 'Une issue ouverte par le propriétaire des dépôts : la boucle la prend seule, en 5 minutes environ.' },
  horaire: { nom: 'Horaire', c: 'y', aide: 'Un départ à heure fixe. À proposer à Claude : c’est lui qui le met en place.' },
  claude: { nom: 'Claude', c: 'o', aide: 'Claude réfléchit, écrit le brief et contrôle. L’exécution part chez Hermes.' },
  hermes: { nom: 'Hermes', c: 'v', aide: 'Le chef d’orchestre : il découpe le travail, le distribue et vérifie.' },
  agents: { nom: 'Sous-agents', c: 't', aide: 'De petits modèles économiques qui codent, parfois plusieurs en même temps.' },
  tests: { nom: 'Tests', c: 'y', aide: 'GitHub construit le projet et lance ses tests. Rouge : retour chez Hermes.' },
  essai: { nom: 'Essai en ligne', c: 'b', aide: 'Une adresse temporaire pour regarder avant de publier. Supprimée à la fin.' },
  relecture: { nom: 'Relecture', c: 'o', aide: 'Claude lit tout le changement : bugs, pertes de données, points sensibles.' },
  accord: { nom: 'Ton accord', c: 'r', aide: 'Seulement pour le sensible : accès, paiement, données, serveur. Tu fusionnes sur GitHub.' },
  fusion: { nom: 'Fusion', c: 'v', aide: 'Le changement rejoint la version principale, puis les tests repassent.' },
  enligne: { nom: 'En ligne', c: 'r', aide: 'Le serveur installe la nouvelle version. Si elle échoue, la précédente revient.' },
  donnees: { nom: 'Données', c: 't', aide: 'Une base, un fichier, un tableur. Y toucher demandera ton accord.' },
  cloche: { nom: 'Alerte', c: 'y', aide: 'Te prévenir : message, e-mail… Le canal est à préciser dans la note.' },
  note: { nom: 'Note', c: 'y', aide: 'Un pense-bête. Il n’est jamais exécuté.' },
};
