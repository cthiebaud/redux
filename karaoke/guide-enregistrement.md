# Guide : s'enregistrer

## Les icônes et leur rôle

| Élément | Où le trouver | Rôle |
|---|---|---|
| <svg class="guide-icon"><use href="svg/icons.svg#icon-gear"></use></svg> | En bas à droite, juste au-dessus du tableau <span class="quote">Quatrain</span> / <span class="quote">Vers</span> / <span class="quote">Mesure</span> | Ouvre/ferme **Réglages** : activer l'enregistrement, gérer ses prises, préférences d'affichage (thème, image de fond, teinte) |
| <div class="guide-icon-set"><svg><use href="svg/icons.svg#icon-play"></use></svg><svg><use href="svg/icons.svg#icon-pause"></use></svg></div> | En bas à gauche, juste au-dessus du footer | Lance/mets en pause la lecture — **c'est aussi lui qui déclenche l'enregistrement** si le micro est armé |
| <svg class="guide-icon guide-arm-red"><use href="svg/icons.svg#icon-record"></use></svg> | Juste au-dessus du bouton de lecture, une fois l'enregistrement activé dans **Réglages** | Arme/désarme le micro. Rouge fixe = armé, clignote = prise en cours. Appuyer dessus pendant une prise l'arrête (elle est sauvegardée) **sans désarmer** ; rappuyer en lance aussitôt une nouvelle |
| <div class="guide-icon-set"><svg><use href="svg/icons.svg#icon-audible"></use></svg><svg><use href="svg/icons.svg#icon-muted"></use></svg></div> | En bas à gauche, boutons <span class="quote">Musique</span> et <span class="quote">Texte</span> | *Et je coupe le son* / *Et je remets le son* |
| <svg class="guide-icon"><use href="svg/icons.svg#icon-reverb"></use></svg> | À côté du bouton <span class="quote">Texte</span> | Ouvre le menu des réverbérations (<span class="quote">Pas de réverb.</span> + liste triée du plus court au plus long effet, avec la durée affichée) — ne concerne que les prises enregistrées, pas la musique |
| <svg class="guide-icon"><use href="svg/icons.svg#icon-share"></use></svg> | Dans **Réglages**, visible seulement si au moins une prise personnelle existe | Partage avec Christophe Thiebaud, par WhatsApp, un mixage (musique + prises non muted) — actif seulement si au moins une prise est audible et le chant original coupé |

## Les étapes

**Important** : utilise un casque ou des écouteurs pour enregistrer — sans ça, le micro capte aussi la musique qui sort des haut-parleurs.

1. <svg class="guide-icon"><use href="svg/icons.svg#icon-gear"></use></svg> Si c'est la première fois : ouvre **Réglages** (en bas à droite, au-dessus du tableau <span class="quote">Quatrain</span> / <span class="quote">Vers</span> / <span class="quote">Mesure</span>) et coche **Activer l'enregistrement**. Le bouton d'armement du micro (carré rouge) apparaît alors juste au-dessus du bouton de lecture.
2. <svg class="guide-icon guide-arm-red"><use href="svg/icons.svg#icon-record"></use></svg> **Arme** le micro (clique sur le carré rouge). Le micro est demandé à ce moment-là, pas encore utilisé.
3. <svg class="guide-icon"><use href="svg/icons.svg#icon-play"></use></svg> **Lance la lecture**. L'enregistrement démarre automatiquement avec la musique.
4. <svg class="guide-icon"><use href="svg/icons.svg#icon-pause"></use></svg> **Mets en pause** : l'enregistrement s'arrête tout seul et le micro se désarme — pour une autre prise, il faut réarmer. Pour arrêter une prise plus tôt **sans** couper la lecture ni désarmer, appuie à nouveau sur le carré rouge : la prise en cours est sauvegardée, le micro reste armé (rouge fixe), prêt pour une nouvelle prise d'une simple pression.
5. Pendant qu'une prise est en cours, la tête de lecture ne bouge plus (flèches, pavé numérique, clic/glisser sur la frise, Début/Fin...) : ces actions sont ignorées, pour ne jamais couper un mot en plein milieu.
6. La prise est automatiquement **nettoyée** (silences au début/à la fin enlevés) et **réglée en volume** pour sonner aussi fort que la musique.
7. Chaque enregistrement crée un nouveau fichier audio, sans écraser les précédents : ce que tu entends est la superposition de toutes les pistes non muted (chant original + chaque prise), mélangée à la musique selon la position du curseur d'équilibre.
8. <svg class="guide-icon"><use href="svg/icons.svg#icon-gear"></use></svg> Si besoin, ouvre **Réglages** pour mute/unmute certaines prises, ou faire le ménage.
9. <svg class="guide-icon"><use href="svg/icons.svg#icon-share"></use></svg> Dans **Réglages**, **partage** le mixage avec Christophe Thiebaud, par WhatsApp : un aperçu s'ouvre pour écouter avant l'envoi.

## Raccourcis clavier

Tout ce qui précède marche aussi au clavier, depuis n'importe où sur la page — inutile de cliquer d'abord sur le bon bouton. Le micro doit avoir été activé une première fois dans **Réglages** pour que <kbd>R</kbd> fasse quelque chose. Sur le pavé numérique, <kbd>8</kbd>/<kbd>2</kbd>/<kbd>4</kbd>/<kbd>6</kbd> font exactement comme <kbd>↑</kbd>/<kbd>↓</kbd>/<kbd>←</kbd>/<kbd>→</kbd> (raccourcis combinés compris), <kbd>7</kbd>/<kbd>1</kbd> comme <kbd>Home</kbd>/<kbd>End</kbd>, et <kbd>9</kbd>/<kbd>3</kbd> comme <kbd>Page préc.</kbd>/<kbd>suiv.</kbd>.

| Touche | Action |
|---|---|
| <kbd>Espace</kbd> | Lecture / Pause — déclenche aussi l'enregistrement si le micro est armé |
| <kbd>←</kbd> / <kbd>→</kbd> | Mesure précédente / suivante |
| <kbd>⌘</kbd>+<kbd>←</kbd> / <kbd>⌘</kbd>+<kbd>→</kbd><br><br><kbd>Page préc.</kbd> / <kbd>suiv.</kbd> | Section précédente / suivante |
| <kbd>⌥</kbd>+<kbd>←</kbd> / <kbd>⌥</kbd>+<kbd>→</kbd> | Quatrain précédent / suivant |
| <kbd>Home</kbd> / <kbd>End</kbd> | Retour au tout début / Aller à la toute fin |
| <kbd>↑</kbd> / <kbd>↓</kbd> | Mix musique / voix |
| <kbd>5</kbd> (pavé numérique) | Mix à 50 / 50 |
| <kbd>C</kbd> | Mode clair / sombre |
| <kbd>B</kbd> | Affiche/masque l'image de fond |
| <kbd>I</kbd> | Affiche/masque la teinte |
| <kbd>M</kbd> | <span class="quote">Musique</span> : coupe/remet le son |
| <kbd>T</kbd> | <span class="quote">Texte</span> : coupe/remet le son |
| <kbd>R</kbd> | Même chose que le carré rouge : arme/désarme, ou arrête la prise en cours sans désarmer (une fois activé dans Réglages) |
| <kbd>S</kbd> | Partage le mixage |
| <kbd>A</kbd> | Ouvre/ferme **Réglages** |
