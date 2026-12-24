/**
 * Points d'ancrage projetés depuis la scène 3D vers l'overlay de légendes.
 * Coordonnées normalisées dans la scène (0..1), `visible` faux si le point
 * sort du cadre ou passe derrière la caméra.
 */
export interface BoxAnchor {
  x: number;
  y: number;
  visible: boolean;
}

export type BoxAnchorMap = Partial<Record<string, BoxAnchor>>;
