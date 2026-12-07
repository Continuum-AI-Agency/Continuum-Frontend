import styles from './archetypes.module.css';

/**
 * Classes that let a renderer grow with the fitted Live piece it sits in (archetypes.module.css).
 * They apply only inside a piece, so a renderer keeps its flow size everywhere else.
 */
export const fitClass = {
  figure: styles.fitFigure ?? '',
  hero: styles.fitHero ?? '',
  chart: styles.fitChart ?? '',
  donut: styles.fitDonut ?? '',
  strip: styles.fitStrip ?? '',
} as const;
