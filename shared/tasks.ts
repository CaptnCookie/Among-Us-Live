import type { Lang } from './index';

export type TaskTemplate = { text: Record<Lang, string> };

export const TASK_PACK: TaskTemplate[] = [
  { text: { en: 'Do 15 jumping jacks.', de: 'Mache 15 Hampelmänner.' } },
  { text: { en: 'Do 10 squats.', de: 'Mache 10 Kniebeugen.' } },
  { text: { en: 'Do 5 push-ups.', de: 'Mache 5 Liegestütze.' } },
  { text: { en: 'Balance a book on your head for 30 seconds.', de: 'Balanciere 30 Sekunden ein Buch auf deinem Kopf.' } },
  { text: { en: 'Do a wall-sit for 20 seconds.', de: 'Mache 20 Sekunden eine Wand-Sitz.' } },
  { text: { en: 'Hop on one leg 10 times.', de: 'Hüpfe 10 Mal auf einem Bein.' } },
  { text: { en: 'Spin around 5 times, then walk a straight line.', de: 'Drehe dich 5 Mal, dann laufe eine gerade Linie.' } },
  { text: { en: 'Find something blue and bring it here.', de: 'Finde etwas Blaues und bring es hierher.' } },
  { text: { en: 'Find something round and bring it here.', de: 'Finde etwas Rundes und bring es hierher.' } },
  { text: { en: 'Find a spoon and bring it here.', de: 'Finde einen Löffel und bring ihn hierher.' } },
  { text: { en: 'Sing the first line of any song out loud.', de: 'Singe die erste Zeile eines Songs laut vor.' } },
  { text: { en: 'Say the alphabet backwards starting from M.', de: 'Sage das Alphabet rückwärts beginnend bei M.' } },
  { text: { en: 'Hold a plank for 20 seconds.', de: 'Halte 20 Sekunden den Unterarmstütz.' } },
  { text: { en: 'Touch your toes 10 times.', de: 'Berühre 10 Mal deine Zehenspitzen.' } },
  { text: { en: 'Clap your hands behind your back 5 times.', de: 'Klatsche 5 Mal hinter deinem Rücken.' } },
  { text: { en: 'Hop like a frog across the room and back.', de: 'Hüpfe wie ein Frosch durch den Raum und zurück.' } },
];
