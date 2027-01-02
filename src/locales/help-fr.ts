import type { HelpMessages } from '../i18n-help.ts';
const fr: HelpMessages = {
  title: 'Aide',
  breadcrumbs: 'Vous êtes ici',
  topicsLabel: "Sujets d'aide",
  link: 'Aide',
  openFull: "Ouvrir dans l'aide",
  onThisPage: 'Sur cette page',
  topics: {
    start: {
      title: 'Premiers pas',
      lead: 'Lancez Tokenbook dans le dossier du projet et choisissez la source des tokens.',
      blocks: [
        {
          id: 'run',
          title: 'Premier lancement',
          steps: [
            'Exécutez `npm install --prefix .tokenbook tokenbook` pour conserver les dépendances de votre application. Dans les commandes suivantes, remplacez `npx tokenbook` par `npx --prefix .tokenbook tokenbook`.',
            'Si le projet ne contient pas encore `tokenbook.config.json`, exécutez `npx --prefix .tokenbook tokenbook init`. Ouvrez l’URL affichée dans le terminal et choisissez la langue et la source des tokens. Ajoutez `--terminal` pour répondre dans le terminal.',
            'Si le projet est déjà configuré, exécutez `npx --prefix .tokenbook tokenbook dev` et ouvrez l’URL affichée dans le terminal. L’adresse par défaut est `http://localhost:3000`.',
          ],
        },
        {
          id: 'sources',
          title: 'Choisir une source de tokens',
          list: [
            'Dans « Kit de démarrage », saisissez une couleur en hexadécimal et choisissez si vous souhaitez un thème sombre. Si le bouton « Créer le kit » apparaît, cliquez dessus.',
            'Dans « Fichiers du projet », sélectionnez les fichiers trouvés ou saisissez un chemin comme `design/*.json`. Choisissez les thèmes à inclure dans `design/themes/`. Cliquez sur « Connecter ». Tokenbook supprime les fichiers non modifiés du kit de démarrage.',
            'Dans « Figma ou Tokens Studio », vérifiez la liste et cliquez sur « Écrire les fichiers ». Si vous les avez enregistrés séparément, connectez-les dans « Fichiers du projet ».',
            'Dans « Styles dans le code », indiquez les dossiers et cliquez sur « Rechercher les valeurs ». Vérifiez la liste et cliquez sur « Créer les tokens » pour enregistrer les valeurs dans `tokens/extracted.json`.',
          ],
          related: {
            topic: 'tokens',
            block: 'import',
            label: 'Prévisualiser et écrire les fichiers importés',
          },
        },
        {
          id: 'folders',
          title: 'Fichiers du projet',
          list: [
            '`tokenbook.config.json` contient les paramètres et les chemins des fichiers. Indiquez les chemins par rapport au dossier de ce fichier.',
            '`tokens/` contient les tokens sources. Le kit de démarrage place les fichiers des thèmes dans `tokens/themes/`.',
            'Utilisez `rules/` pour les directives, `pages/` pour les pages Markdown et `tokenbook-changes/` pour le journal des modifications.',
          ],
        },
        {
          id: 'result',
          title: 'Trouver un token',
          text: [
            'Appuyez sur `/`, Ctrl+K ou ⌘K. Saisissez un nom, une variable CSS ou une valeur. Vérifiez aussi les couleurs et tailles proches.',
            'Sélectionnez un résultat avec les flèches et appuyez sur Entrée. Dans le catalogue, cliquez sur une vignette pour ouvrir la fiche du token.',
            'Comparez les valeurs selon le thème et copiez le code de la fiche. Passez d’une fiche à l’autre avec ← et →. Appuyez sur Échap pour fermer.',
          ],
        },
        {
          id: 'edit',
          title: 'Publier les modifications',
          text: [
            'En mode `dev`, l’éditeur enregistre les modifications dans les fichiers du projet. Vérifiez-les dans Git.',
            'Exécutez `npx tokenbook build` et transférez le contenu de `tokenbook-static/` chez votre hébergeur. Le site publié est en lecture seule.',
          ],
        },
      ],
    },
    tokens: {
      title: 'Tokens',
      lead: 'Créez des tokens dans l’éditeur, connectez des fichiers JSON ou importez des tokens dans d’autres formats.',
      blocks: [
        {
          id: 'manage',
          title: 'Créer, modifier ou supprimer un token',
          text: [
            'Dans « Tokens », cliquez sur « Créer un token ». Indiquez un chemin comme `space.card.gap`, puis choisissez le type, le fichier et la valeur.',
            'Ouvrez la fiche et cliquez sur « Modifier ». La valeur de base s’applique aux thèmes sans valeur spécifique.',
            'Quand vous renommez un token, Tokenbook actualise les références dans les tokens et les directives. Recherchez l’ancien nom dans le code du projet.',
            'Vérifiez les références au token avant de le supprimer. Si `legacyFill` pointe vers `fill`, modifiez d’abord la référence dans `legacyFill`. Actualisez les directives et les pages. « Supprimer le token » le retire de la base et de tous les thèmes.',
          ],
        },
        {
          id: 'format',
          title: 'Format des tokens',
          text: [
            'Utilisez du JSON conforme à DTCG 2025.10. Indiquez la valeur dans `$value`. Définissez `$type` pour chaque token ou une seule fois pour le groupe.',
          ],
          code: '{\n  "color": {\n    "$type": "color",\n    "blue": {\n      "600": {\n        "$value": { "colorSpace": "srgb", "components": [0.145, 0.388, 0.922] }\n      }\n    }\n  }\n}',
        },
        {
          id: 'where',
          title: 'Connecter des fichiers JSON',
          text: [
            'Ajoutez le chemin à `source` dans `tokenbook.config.json`. Le motif `tokens/*.json` inclut uniquement les fichiers JSON situés directement dans `tokens/`, sans les sous-dossiers.',
            'Définissez les valeurs propres à chaque thème dans `themes`. Vérifiez le résultat avec `npx tokenbook check`.',
          ],
        },
        {
          id: 'refs',
          title: 'Référencer un autre token',
          text: [
            'Donnez à `$value` un chemin entre accolades, par exemple `{color.blue.600}`. Si la couleur change dans le thème sombre, le token qui y fait référence change aussi.',
            'Utilisez `$ref` avec un pointeur JSON pour lire un champ dans une valeur. Utilisez `$extends` pour hériter d’un groupe. Modifiez les valeurs héritées dans le groupe d’origine.',
          ],
        },
        {
          id: 'themes',
          title: 'Ajouter un thème',
          text: [
            'Reprenez les chemins de la base. Indiquez seulement les valeurs qui changent dans ce thème.',
            'Ouvrez Paramètres → Apparence → Thèmes. Cliquez sur « Ajouter un thème », indiquez le nom et le chemin du fichier, puis enregistrez. Comparez les valeurs dans la fiche du token.',
          ],
        },
        {
          id: 'foreign',
          title: 'Compatibilité du format',
          text: [
            'Tokenbook lit les fichiers Style Dictionary avec `value` et `type` ainsi que les valeurs comme `#2563eb` et `16px`. La commande `check` vérifie la conformité à DTCG et peut signaler ces entrées.',
            'Pour les clés sans hiérarchie comme `button-primary-hover`, ajoutez `"nameSeparator": "-"` à la configuration. Le site regroupe le token sans changer le nom de sa variable CSS.',
          ],
        },
        {
          id: 'import',
          title: 'Importer des tokens',
          steps: [
            'Ouvrez Paramètres → Importation. Choisissez un format, importez un fichier ou collez son contenu, puis cliquez sur « Aperçu de l’importation ». Pour importer directement depuis Figma, cliquez sur « Récupérer depuis Figma ».',
            'Si vous changez de dossier, cliquez sur « Actualiser l’aperçu ». Vérifiez les fichiers à créer ou à ignorer. Les fichiers existants restent intacts.',
            'Laissez « Ajouter au projet » activé pour inclure les fichiers et les thèmes dans la configuration. Pour une copie séparée, choisissez un autre dossier et désactivez cette option.',
            'Cliquez sur « Écrire les fichiers ». Vérifiez le résultat et le dossier de destination.',
          ],
        },
        {
          id: 'check',
          title: 'Valider les modifications',
          text: [
            'Exécutez `npx tokenbook check`. Repérez le fichier et le token dans le rapport. Corrigez le type, la valeur ou la référence, puis relancez le contrôle.',
            'Avant de pousser vos modifications, exécutez `npx tokenbook build --check`. La commande vérifie les tokens et le contraste, puis teste la compilation dans un dossier temporaire sans remplacer la version actuelle.',
            'Ajoutez `--strict` à l’une ou l’autre commande pour qu’un avertissement de validation des tokens entraîne aussi un échec.',
          ],
        },
      ],
    },
    rules: {
      title: 'Règles',
      lead: 'Expliquez dans les règles quels tokens utiliser selon la situation.',
      blocks: [
        {
          id: 'add',
          title: 'Ajouter une règle',
          text: [
            'Ouvrez « Directives » ou une section de la page « Tokens ». Cliquez sur « Ajouter une règle », choisissez une section, un groupe ou un token, rédigez la règle et enregistrez.',
            'Pour ajouter une règle manuellement, créez un fichier Markdown dans `rules/`.',
          ],
        },
        {
          id: 'names',
          title: 'Noms des fichiers',
          list: [
            '`index.md` pour les règles générales de la vue d’ensemble.',
            '`colors.md` pour la section d’identifiant `colors`.',
            '`color.text.md` pour le groupe ou le token portant cet identifiant.',
          ],
        },
        {
          id: 'write',
          title: 'Écrire une règle',
          text: [
            'Précisez quand utiliser le token et par quoi le remplacer. Dans Markdown, `{color.fg.default}` crée un lien vers sa fiche. Dans les blocs de code, les références restent du texte brut.',
          ],
          code: '## À faire\n\n- Associez {color.bg.default} à {color.fg.default}.\n\n## À éviter\n\n- Utiliser directement les couleurs de la palette.',
        },
        {
          id: 'pages',
          title: 'Ajouter une page au menu',
          steps: [
            'Créez `pages/usage.md` et commencez par `# Using tokens`. Ce titre apparaîtra dans le menu.',
            'Pour créer un lien vers la fiche, placez le nom du token entre accolades, par exemple `{color.text.primary}`.',
            'Ouvrez Paramètres → Publication → Pages. Vérifiez que `pages/*.md` inclut votre fichier. Enregistrez les modifications et testez le lien sur la page.',
          ],
        },
      ],
    },
    audit: {
      title: 'Audit',
      lead: 'Vérifiez les contrastes, les échelles et l’utilisation des tokens dans le code.',
      blocks: [
        {
          id: 'read',
          title: 'Lire le rapport',
          list: [
            '« Violation » indique un contraste inférieur au seuil. Ajustez les couleurs et relancez le contrôle.',
            'Pour « À examiner », vérifiez l’usage du token dans l’interface. Conservez la valeur si elle convient.',
            '« Correct » indique que le contrôle n’a détecté aucun problème.',
          ],
        },
        {
          id: 'text',
          title: 'Contraste du texte',
          text: [
            'Le niveau AA des WCAG exige au moins 4,5:1 pour le texte courant et 3:1 pour le grand texte. Vérifiez la paire dans chaque thème.',
            'Tokenbook associe les couleurs selon les noms des tokens. Définissez vos propres paires de texte et de fond dans `contrast`.',
          ],
        },
        {
          id: 'nonText',
          title: 'Contraste des bordures et des icônes',
          text: [
            'Dans le thème concerné, vérifiez que les bordures, icônes et indicateurs de focus essentiels ont un contraste d’au moins 3:1 avec la couleur adjacente.',
          ],
        },
        {
          id: 'apca',
          title: 'Comparer APCA et WCAG',
          text: [
            'Comparez les résultats APCA et WCAG pour la même paire de texte et de fond. Vérifiez les tailles de police adaptées. Si les résultats divergent, examinez le texte dans l’interface réelle.',
          ],
        },
        {
          id: 'graph',
          title: 'Références à la palette',
          text: [
            'Repérez les couleurs de la palette utilisées par d’autres tokens. Avant de supprimer une couleur sans référence, vérifiez si le code l’utilise directement.',
          ],
        },
        {
          id: 'cvd',
          title: 'Couleurs d’état',
          text: [
            'Comparez les couleurs de succès, d’erreur et d’avertissement dans les simulations de perception des couleurs. Si elles se distinguent mal, ajoutez un libellé ou une icône.',
          ],
        },
        {
          id: 'scale',
          title: 'Échelles de couleur',
          text: [
            'Repérez les niveaux qui rompent la progression de la luminosité. Comparez aussi les niveaux de même numéro sur différentes échelles.',
          ],
        },
        {
          id: 'grid',
          title: 'Espacement et typographie',
          text: [
            'L’audit signale les espacements qui ne suivent pas la grille de 4 px et les tailles de police inférieures à 12 px. Comparez-les aux règles de votre système.',
          ],
        },
        {
          id: 'system',
          title: 'États et thèmes',
          text: [
            'Vérifiez les états manquants et les couleurs ou ombres identiques dans tous les thèmes. L’audit signale aussi les contours de focus de moins de 2 px et l’absence de variantes à animations réduites.',
          ],
        },
        {
          id: 'usage',
          title: 'Trouver des tokens dans le code',
          text: [
            'Ouvrez Paramètres → Audit → Utilisation dans le code. Indiquez les dossiers par rapport au fichier de configuration et enregistrez. Pour une analyse ponctuelle, exécutez `npx tokenbook usage ./src`.',
            'Le rapport liste les références aux variables CSS, les couleurs hexadécimales et les tailles en pixels qui correspondent aux tokens. Avant de supprimer un token, vérifiez que tous les dossiers concernés ont été analysés.',
            'Si le rapport suggère `size.8` pour `8px`, examinez la ligne de code et ouvrez la fiche du token. Vérifiez qu’il convient à cette propriété dans chaque thème.',
          ],
        },
        {
          id: 'cli',
          title: 'Lancer l’audit dans le terminal',
          text: [
            'Exécutez `npx tokenbook audit`. En cas de contraste insuffisant, la commande renvoie le code 1. Ajoutez `--json` pour obtenir le résultat en JSON.',
          ],
        },
        {
          id: 'off',
          title: 'Désactiver un contrôle',
          text: [
            'Dans Paramètres → Audit → Contrôles de l’audit, désactivez le contrôle et enregistrez. La commande `npx tokenbook audit` l’ignorera également.',
          ],
        },
      ],
    },
    ai: {
      title: 'Pour l’IA',
      lead: 'Choisissez un modèle dans les paramètres ou donnez à un assistant externe les fichiers de contexte et l’accès à MCP.',
      blocks: [
        {
          id: 'assistant',
          title: 'Connecter l’assistant IA',
          steps: [
            'Ouvrez Paramètres → IA. Cliquez sur Connecter l’IA et choisissez le fournisseur.',
            'Si nécessaire, cliquez sur « Obtenir une clé API ». Copiez le modèle dans `.env.local` à côté de `tokenbook.config.json`. Collez la clé après le signe égal. Excluez le fichier de Git. L’exemple utilise OpenAI.',
            'Pour un serveur personnalisé, définissez ensemble `AI_BASE_URL` et `AI_API_KEY`. Un serveur local ne nécessite que `AI_BASE_URL=http://127.0.0.1:11434/v1`.',
            'Enregistrez le fichier et revenez à la fenêtre de configuration. « Clé API trouvée » indique que l’éditeur a lu la clé. La liste des modèles se charge automatiquement, sans envoi de données du projet ni génération de réponse.',
            'Choisissez un modèle. Si le niveau de raisonnement est réglable, déplacez le curseur. Auto adapte le niveau à la tâche.',
            'Choisissez « Sans raisonnement » pour le désactiver. Si ce choix est absent, essayez un autre modèle. Le niveau « Faible » laisse le raisonnement actif.',
            'Cliquez sur Enregistrer. Tokenbook conserve le choix dans `.tokenbook/ai.json`. Cliquez sur Configurer pour le modifier.',
            'Si la liste est indisponible, vérifiez vos droits et cliquez sur « Réessayer ». Le modèle enregistré reste visible. L’accès au catalogue ne garantit pas que le modèle répondra.',
            'Utilisez l’interrupteur de la fiche. Désactiver l’assistant ou changer de fournisseur efface la discussion et le brouillon. La clé reste dans l’environnement. Réactivez l’assistant pour retrouver le modèle et le niveau enregistrés.',
          ],
          code: 'OPENAI_API_KEY=your-openai-key',
        },
        {
          id: 'assistant-chat',
          title: 'Changer de modèle dans le chat',
          text: [
            'Cliquez sur « Demander à l’IA » en bas à droite de l’éditeur. Saisissez une question ou choisissez un exemple de la page actuelle. Vous pouvez le modifier avant l’envoi.',
            'En bas du champ, choisissez un modèle du même fournisseur et, si possible, le niveau de raisonnement. Le choix s’applique dès le prochain message dans cette discussion uniquement.',
            'Si un seul niveau est disponible, il est fixe. « Réglage du modèle » laisse le choix au fournisseur. Si « Confirmer » apparaît après un changement de modèle, vérifiez le réglage avant l’envoi.',
            'Saisissez jusqu’à 4 000 caractères. Appuyez sur Entrée pour envoyer ou Maj+Entrée pour passer à la ligne. Vous pouvez préparer une autre question pendant l’attente. Arrêter ou réessayer conserve le brouillon.',
            '« Nouvelle discussion » efface la conversation, le brouillon et le sujet joint, puis rétablit les paramètres du projet. Les modifications de la discussion précédente ne peuvent plus être annulées.',
          ],
        },
        {
          id: 'assistant-data',
          title: 'Données reçues par le modèle',
          text: [
            'La requête inclut votre question, la langue et le type de page. Pour les questions sur Tokenbook, l’assistant ajoute un extrait de l’aide locale. Un lien sous la réponse ouvre la section. Si la question porte sur un token, ses valeurs peuvent être envoyées.',
            'Pour les tâches du projet, l’assistant peut inclure jusqu’à huit messages récents de la révision actuelle, une sélection de tokens et de règles visibles, des résultats d’audit et les modifications sélectionnées. Les paramètres de publication et de contexte s’appliquent.',
            'La génération de texte envoie aussi le brouillon non enregistré. Vérifiez que vous pouvez le partager. Ne collez aucune clé dans le chat.',
          ],
        },
        {
          id: 'assistant-use',
          title: 'Examiner une suggestion',
          steps: [
            'Cliquez sur « Demander à l’IA » dans la fiche, « Suggérer une correction » dans l’audit ou « Expliquer les changements » dans le journal des modifications. Vérifiez la question et envoyez-la. La croix à côté du sujet le retire de la requête.',
            'Si le modèle propose une valeur, cliquez sur « Vérifier la modification ». Comparez les valeurs, les tokens concernés et les résultats d’audit prévus. Le fichier reste intact.',
            '« Appliquer la modification » met à jour une définition. « Annuler la modification » rétablit la valeur précédente dans la même discussion tant que le projet n’a pas changé depuis. En cas de conflit, reposez la question.',
            'Insérez les descriptions et les règles dans le formulaire, modifiez-les et enregistrez. Modifier le texte pendant l’attente annule la requête.',
          ],
        },
        {
          id: 'files',
          title: 'Fichiers de contexte pour l’IA',
          list: [
            '`llms.txt` contient un aperçu et des liens.',
            '`llms-full.txt` rassemble le contexte détaillé dans un fichier.',
            '`tokens.md` liste les tokens en Markdown. `tokens.json` fournit les données structurées.',
            '`DESIGN.md` résume le système de conception.',
          ],
        },
        {
          id: 'update',
          title: 'Mettre à jour les copies des fichiers',
          text: [
            'L’éditeur actualise les copies à l’enregistrement des tokens, directives, paramètres ou importations. Par défaut, elles se trouvent dans le dossier de compilation. Modifiez le chemin dans « Contexte IA » ou Paramètres → IA.',
            'Si vous avez modifié les sources hors de l’éditeur, sauvegardez d’abord les retouches manuelles des copies. Cliquez sur « Mettre à jour les copies ». Tokenbook écrase les fichiers sélectionnés et indique lesquels ont changé.',
            'Si la mise à jour des copies échoue, vos modifications sont déjà enregistrées. Vérifiez le chemin et les droits d’écriture, puis réessayez.',
            'Pour un export ponctuel vers un autre dossier, exécutez `npx tokenbook context --out docs-context`.',
          ],
        },
        {
          id: 'mcp',
          title: 'Connecter un client MCP',
          steps: [
            'Dans Paramètres → IA → Serveur MCP, activez le serveur et choisissez les outils. Pour un test local, exécutez `npx tokenbook mcp --port 3100`.',
            'Saisissez l’URL du terminal dans un client compatible avec MCP sur HTTP. Ouvrez Contexte IA → Serveur MCP dans l’éditeur. Copiez une question de « Que demander » dans le client. Les exemples dépendent des outils activés.',
            'Dépliez un scénario dans « Tâches de l’agent ». L’agent doit accéder au projet local pour exécuter des commandes et comparer les modifications avec Git.',
            'Pour publier, exécutez `npx tokenbook build` puis `npx tokenbook start --port 8080` sur un serveur Node.js. Conservez la configuration et les sources sur le serveur. Limitez l’accès si les données sont privées.',
          ],
        },
      ],
    },
    settings: {
      title: 'Paramètres et publication',
      lead: 'Configurez la documentation de votre équipe et choisissez le contenu à publier.',
      blocks: [
        {
          id: 'project',
          title: 'Nom, langues et thèmes du site',
          text: [
            'Dans « Général », saisissez le nom, la description et les liens. Dans « Langues », choisissez la langue par défaut et activez les autres langues. Configurez les thèmes dans « Apparence ».',
            'Pour ajouter une traduction, téléchargez le modèle, traduisez les valeurs et importez le fichier. Conservez les noms des variables et le signe `#`. Exemple en anglais : `{count, plural, one {# token} other {# tokens}}`.',
          ],
        },
        {
          id: 'assistant',
          title: 'Assistant IA',
          text: [
            'Dans « IA », connectez un modèle ou modifiez ses paramètres. Ouvrez la discussion en bas à droite de l’éditeur.',
          ],
          related: {
            topic: 'ai',
            block: 'assistant',
            label: 'Connecter et utiliser l’assistant',
          },
        },
        {
          id: 'generate',
          title: 'Enregistrer les fichiers de style',
          steps: [
            'Ouvrez CSS et choisissez les formats. Utilisez les onglets pour voir un aperçu de chaque fichier.',
            'Indiquez les chemins relatifs à `tokenbook.config.json`, par exemple `src/styles/tokens.swift` pour SwiftUI et `src/styles/tokens.xml` pour Android. Tout champ vide est ignoré, même si un exemple de chemin y apparaît.',
            'Cliquez sur « Enregistrer » sur la page CSS pour écrire les fichiers. Paramètres → Publication enregistre uniquement les formats et les chemins.',
          ],
        },
        {
          id: 'show',
          title: 'Choisir ce que les visiteurs voient',
          text: [
            'Dans « Publication », choisissez les sections de tokens et les pages. Configurez le menu et la fiche du token dans « Apparence ». Enregistrez et générez à nouveau le site.',
          ],
        },
        {
          id: 'import',
          title: 'Importer les variables Figma',
          text: [
            'Définissez `FIGMA_TOKEN` avec l’autorisation `file_variables:read` dans `.env.local` à côté de `tokenbook.config.json`. Relancez `npx tokenbook dev`.',
            'Dans « Importation », saisissez l’URL ou la clé du fichier Figma. Enregistrez les paramètres et cliquez sur « Récupérer depuis Figma ». Sans accès à l’API, importez un fichier JSON contenant les variables.',
          ],
        },
        {
          id: 'agents',
          title: 'Audit et contexte IA',
          text: [
            'Dans « Audit », choisissez les contrôles et les dossiers à analyser. Dans « IA », sélectionnez les fichiers de contexte, les données à inclure et les outils MCP à activer.',
          ],
        },
        {
          id: 'save',
          title: 'Enregistrer les modifications',
          text: [
            'Cliquez sur « Enregistrer ». En cas d’erreur, corrigez le champ indiqué et réessayez.',
            'Si le fichier a changé, dépliez « Comparer au fichier ». Cliquez sur « Réinitialiser » pour abandonner le brouillon et recharger les paramètres du disque.',
            'Cliquez sur « Continuer avec mes modifications » pour les appliquer à la dernière version. Vérifiez les listes. Chaque liste modifiée remplacera entièrement celle du fichier. Rien n’est écrit avant de cliquer sur « Enregistrer ».',
            'Si la comparaison est impossible, copiez le brouillon, rouvrez le formulaire et réappliquez les modifications.',
          ],
        },
        {
          id: 'build',
          title: 'Générer et servir le site',
          text: [
            'Exécutez `npx tokenbook build`. Transférez le contenu de `tokenbook-static/` sur un hébergement statique. Pour changer de dossier, définissez `output` ou utilisez `--out`.',
            'Commencez avec un dossier vide ou contenant les copies de contexte et `.tokenbook-context`. Les compilations suivantes préservent les fichiers ajoutés, comme `CNAME`. En cas de conflit de chemin, déplacez votre fichier et réessayez.',
            'Pour un aperçu local, exécutez `npx tokenbook start --host 127.0.0.1 --no-mcp`. Si vous avez utilisé `--out` ou `--base-path` à la compilation, reprenez les mêmes options au démarrage du serveur.',
          ],
        },
        {
          id: 'github',
          title: 'GitHub Pages',
          steps: [
            'Pour un nouveau projet, exécutez `npx tokenbook init --github`. La commande ajoute un workflow et attribue à `basePath` le nom du dossier. Si le projet est déjà configuré, ajoutez le workflow manuellement.',
            'Si le nom du dossier diffère de celui du dépôt, ajustez `basePath`. Sur GitHub, choisissez Settings → Pages → Source → GitHub Actions.',
            'Le workflow vérifie les tokens à chaque pull request et publie le site lors des envois vers `main`.',
          ],
        },
        {
          id: 'hidden',
          title: 'Contenu caché',
          text: [
            'En mode `dev`, les sections masquées et les pages intégrées désactivées restent visibles. La compilation les exclut. Sélectionnez les pages Markdown séparément dans « Pages ». Limitez l’accès chez votre hébergeur si nécessaire.',
          ],
        },
        {
          id: 'versions',
          title: 'Versions du site et journal des modifications',
          text: [
            'Générez chaque version dans un dossier distinct, par exemple avec `npx tokenbook build --base-path /v1.2.0 --out tokenbook-static-v1.2.0`. Publiez-la à ce chemin et ajoutez son URL dans Paramètres → Général → Versions du site.',
            'Ouvrez Journal des modifications → Copie de travail et cliquez sur « Changer de version ». Saisissez une branche, un tag ou un commit Git et cliquez sur « Comparer ». Filtrez par thème pour repérer les valeurs modifiées et les nouveaux problèmes de contraste. « Historique » affiche les entrées enregistrées.',
            'Sur téléphone, dépliez « Filtres ». Choisissez « Par référence » pour voir les tokens qui ont hérité d’une nouvelle valeur. Si la liste est vide, cliquez sur « Réinitialiser les filtres ».',
            'Dans « Comparer les composants », choisissez un exemple, une largeur et un état. Configurez `playground` pour activer le panneau. Le lien conserve la révision Git et les paramètres d’aperçu. Ouvrez-le dans le même projet avec les mêmes fichiers pour reproduire la comparaison.',
          ],
        },
        {
          id: 'snapshots',
          title: 'Capturer les aperçus des composants',
          text: [
            'Installez Playwright et Chromium. Copiez le lien de l’exemple et remplacez `URL` dans `npx tokenbook snapshots "URL" --out shots-01` par ce lien. Utilisez un nouveau dossier.',
          ],
        },
        {
          id: 'history',
          title: 'Consigner les modifications et vérifier la compilation',
          text: [
            'Les modifications de tokens dans l’éditeur et les importations qui changent les tokens du site créent des entrées dans `tokenbook-changes/`. Après une modification manuelle, exécutez `npx tokenbook diff --git HEAD --record` avant le commit. Ajoutez `--name 1.2.0` pour nommer l’entrée.',
            'En CI, récupérez la branche cible de la pull request. Pour `origin/main`, exécutez `npx tokenbook diff --git origin/main --impact --fail-on-new-warnings`. Remplacez `origin/main` si la branche cible est différente. Les nouveaux avertissements font échouer le contrôle.',
          ],
          related: {
            topic: 'tokens',
            block: 'check',
            label: 'Vérifier la compilation avant publication',
          },
        },
      ],
    },
  },
};
export default fr;
