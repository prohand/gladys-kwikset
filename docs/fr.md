# Kwikset

Pilotez vos serrures connectées Kwikset (Halo, Aura et autres modèles Wi-Fi) depuis Gladys : verrouillage, déverrouillage, état du pêne et niveau de batterie.

L'intégration passe par le **cloud Kwikset**, comme l'application Kwikset et l'intégration Home Assistant : les serrures Kwikset n'ont pas d'API locale. Une connexion Internet est nécessaire, et le service Kwikset est disponible aux États-Unis et au Canada.

## Installation

1. Dans Gladys, ouvrez **Intégrations**, puis le store des intégrations externes.
2. Cherchez **Kwikset** et cliquez sur **Installer**.
3. Attendez que le conteneur démarre : l'intégration apparaît dans la liste.

## Configuration

1. Ouvrez l'onglet **Configuration** de l'intégration.
2. Saisissez l'**e-mail** et le **mot de passe** de votre compte Kwikset (celui de l'application Kwikset), puis **enregistrez**.
3. Cliquez sur **Se connecter**. Kwikset envoie un **code de vérification** par SMS (ou par e-mail si votre numéro n'est pas vérifié).
4. Saisissez le code dans **Valider le code** et confirmez. L'état passe à « connecté ».
5. Ouvrez l'onglet **Découverte** et ajoutez vos serrures.

La session est conservée : pas besoin d'un nouveau code au redémarrage de Gladys. Si Kwikset met fin à la session (mot de passe changé, compte déconnecté), l'état l'indique : cliquez de nouveau sur **Se connecter**.

Réglages facultatifs :

- **Intervalle de rafraîchissement** : fréquence de lecture de chaque serrure sur le cloud (60 à 900 secondes, 60 par défaut).
- **Seuil de batterie faible** : niveau sous lequel le déclencheur « Batterie faible » se déclenche (20 % par défaut).

## Utilisation

Chaque serrure devient un appareil Gladys avec deux fonctionnalités :

- **Verrou** : verrouillé / déverrouillé, pilotable depuis le tableau de bord, l'application et les scènes (action « Contrôler un appareil ») ;
- **Batterie** : niveau en pourcentage.

Après une commande, Gladys affiche tout de suite le nouvel état ; les lectures suivantes le confirment une fois le pêne déplacé. Une serrure coincée garde son dernier état connu et déclenche le déclencheur ci-dessous.

## Scènes et tableaux de bord

**Déclencheurs de scène**

- **Serrure actionnée hors de Gladys** : une serrure a été verrouillée, déverrouillée ou s'est coincée (clavier, clé, application Kwikset, verrouillage automatique). Filtres : serrure, nouvel état. Variables : `state` (`locked`, `unlocked`, `jammed`) et `device_name`. Les commandes envoyées par Gladys ne le déclenchent pas : une scène ne peut donc pas boucler dessus.
- **Batterie faible** : la batterie d'une serrure est passée sous le seuil. Filtre : serrure. Variables : `battery` et `device_name`.
- **Session Kwikset expirée** : Kwikset a refusé la session, les serrures ne sont plus mises à jour. Variable : `email`. Pratique pour recevoir une notification.

**Actions de scène**

- **Verrouiller toutes les serrures Kwikset** : verrouille chaque serrure qui ne l'est pas encore. Sorties : `locked_count`, `failed_count`, `all_locked`.
- **Rafraîchir les serrures Kwikset** : lit chaque serrure maintenant. Sorties : `all_locked`, `unlocked_count`, `jammed_count`, `lowest_battery` (-1 si inconnue). Exemple : le soir, rafraîchir, puis envoyer une notification si `all_locked` est faux.

**Widget de tableau de bord**

- **Serrures Kwikset** : nombre de serrures verrouillées, batterie la plus faible, une ligne par serrure (état et batterie, en couleur) et les boutons **Tout verrouiller** (avec confirmation) et **Rafraîchir**.

## Aide

Une question ou un problème ? Posez-la sur le [forum de la communauté Gladys](https://community.gladysassistant.com) ou ouvrez une issue sur le [dépôt GitHub](https://github.com/prohand/gladys-kwikset/issues).
