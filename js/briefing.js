// The short text to paste into Claude or ChatGPT for a role play. It holds only checked lines and nothing about the learner beyond the lesson itself.
const plainText = (s) => s.replaceAll('*', '');

export function briefing(situation, language) {
  const lines = situation.lines.filter((l) => l.ok);
  const say = lines.filter((l) => l.role === 'say').map((l) => `- ${l.pl}`), hear = lines.filter((l) => l.role === 'hear').map((l) => `- ${l.pl}`);
  const t = language === 'en' ? {
    open: "Let's do a role play in Polish. I'm a complete beginner and I speak Spanish and English.",
    place: 'Situation', me: 'My goal, as my app puts it', you: 'Your part', say: 'What I am learning to say', hear: 'Things you might say',
    rules: [
      'During the dialogue, speak only Polish to me, slowly and one short sentence at a time. Wait for my answer.',
      'Keep to these sentences and very common words. Change a detail now and then, so I can’t guess what comes next.',
      'If I ask you to repeat, slow down or explain, do it the way a real person would.',
      'Once I have answered you five times, end the dialogue and tell me in English up to two specific things I can improve.',
    ],
  } : {
    open: 'Vamos a hacer un juego de rol en polaco. Soy principiante y hablo español.',
    place: 'Situación', me: 'Mi objetivo, tal como me lo da la app', you: 'Tu papel', say: 'Lo que estoy aprendiendo a decir', hear: 'Lo que tú podrías decir',
    rules: [
      'Durante el diálogo, háblame solo en polaco, despacio y con una frase corta cada vez. Espera mi respuesta.',
      'Usa estas frases y palabras muy comunes. Cambia algún detalle de vez en cuando, para que no pueda adivinar lo que viene.',
      'Si te pido que repitas, que vayas más despacio o que me lo expliques, hazlo como lo haría una persona.',
      'Cuando te haya respondido cinco veces, termina el diálogo y dime en español hasta dos cosas concretas que pueda mejorar.',
    ],
  };
  return [
    t.open, '',
    `${t.place}: ${situation.title[language]}.`, `${t.me}: “${plainText(situation.goal[language])}”`, `${t.you}: ${plainText(situation.role[language])}`,
    ...(say.length ? ['', `${t.say}:`, ...say] : []), ...(hear.length ? ['', `${t.hear}:`, ...hear] : []),
    '', ...t.rules.map((r, i) => `${i + 1}. ${r}`),
  ].join('\n');
}
