---
description: Principes UX et accessibilité pour le frontend cartographique
applyTo: "{apps/web/**/*.html,apps/web/**/*.css,apps/web/**/*.js}"
---

# UX du frontend

- Donner la priorité à la carte, notamment sur mobile ; garder les commandes
  lisibles et accessibles sans masquer inutilement le secteur consulté.
- Préserver les repères visuels lors des changements d'état : par exemple, un
  panneau replié conserve la largeur, les marges et la position de son titre et
  de son contrôle ; seul son contenu se masque et sa hauteur diminue.
- Conserver les recherches et filtres sélectionnés au repli. Utiliser des
  contrôles sémantiques accessibles au clavier, avec un focus visible et un état
  ouvert ou fermé identifiable sans dépendre uniquement de la couleur.
- Harmoniser les dimensions et l'alignement des commandes voisines : par exemple,
  aligner un bouton ajouté aux contrôles MapLibre sur leur taille et leur bord,
  tout en conservant un espace entre les groupes et une utilisation tactile aisée.
- Vérifier dans le navigateur les couleurs et l'opacité effectives au survol,
  notamment sur la carte : les styles MapLibre peuvent prendre priorité sur les
  styles du projet. Si un fond opaque est attendu, confirmer qu'il le reste au
  survol plutôt que de se fier à la seule déclaration CSS.
- Vérifier sur mobile et ordinateur, à la souris ou au tactile et au clavier :
  alignements avant/après, débordements, lisibilité de la carte et conservation
  des sélections. Vérifier également les états de chargement, vide et erreur
  lorsque la modification les concerne.

## Learnings

- Préserver le style des liens des pages légales défini dans
  [`legal.css`](../../apps/web/src/legal.css) : pas de soulignement,
  espacement fixe de `.01em` et contour de texte de `.3px`, clair au repos puis
  de la couleur du texte au survol, au focus clavier et pour la page courante.
  Ne pas remplacer cet effet par un changement de graisse, qui déplace le texte ;
  conserver aussi le contour de focus visible.
