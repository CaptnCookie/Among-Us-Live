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
  { text: { en: 'Count the chairs in the room.', de: 'Zähle die Stühle im Raum.' } },
  { text: { en: 'Count the pillows on the sofa.', de: 'Zähle die Kissen auf dem Sofa.' } },
  { text: { en: 'Read the title of a book aloud.', de: 'Lies den Titel eines Buches laut vor.' } },
  { text: { en: 'Count the pictures on the walls.', de: 'Zähle die Bilder an den Wänden.' } },
  { text: { en: 'Count the doors of the room.', de: 'Zähle die Türen des Raums.' } },
  { text: { en: 'Count the light switches.', de: 'Zähle die Lichtschalter.' } },
  { text: { en: 'Name the colors of three objects nearby.', de: 'Nenne die Farben von drei Gegenständen in der Nähe.' } },
  { text: { en: 'Count the windows.', de: 'Zähle die Fenster.' } },
  { text: { en: 'Read the time from a clock.', de: 'Lies die Uhrzeit von einer Uhr ab.' } },
  { text: { en: 'Count the lamps in the room.', de: 'Zähle die Lampen im Raum.' } },
];

export const COOP_TASK_PACK: TaskTemplate[] = [
  { text: { en: 'Do 10 high-fives with your partner.', de: 'Mache 10 High-Fives mit deinem Partner.' } },
  { text: { en: 'Carry one object together to this station.', de: 'Tragt gemeinsam einen Gegenstand zu dieser Station.' } },
  { text: { en: 'One balances a book on their head, the other counts aloud to 20.', de: 'Einer balanciert ein Buch auf dem Kopf, der andere zählt laut bis 20.' } },
  { text: { en: 'Build a tower of 5 cups together.', de: 'Baut gemeinsam einen Turm aus 5 Bechern.' } },
  { text: { en: 'One closes their eyes, the other guides them 10 steps.', de: 'Einer macht die Augen zu, der andere führt ihn 10 Schritte.' } },
  { text: { en: 'Sing one line of a song together as a duet.', de: 'Singt zusammen eine Zeile eines Songs im Duett.' } },
  { text: { en: 'Do 5 squats back to back with your partner.', de: 'Macht 5 Kniebeugen Rücken an Rücken mit deinem Partner.' } },
  { text: { en: 'One draws a shape on the other\u2019s back with a finger, the other guesses it.', de: 'Einer zeichnet mit dem Finger eine Form auf den Rücken des anderen, der andere rät sie.' } },
];
