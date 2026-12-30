/**
 * FabLy Fonía — Configuración editable de rutinas vocales guiadas.
 *
 * Puedes editar duraciones, textos o añadir nuevos pasos libremente.
 * Campos de cada paso:
 *   - title: nombre breve del ejercicio
 *   - durationSec: duración total del paso en segundos
 *   - instruction: indicación técnica clara
 *   - tip: consejo corto complementario
 *   - audioCue: 'none' | 'hum' | 'glide_down' (tono de referencia opcional si el audio está activo)
 *   - phases: ciclo repetitivo visual [{ key: 'inhale'|'hold'|'exhale'|'sound'|'rest', label: string, sec: number }]
 */

export const ROUTINE_LABELS = {
  calentamiento: 'Calentamiento',
  pausa: 'Pausa',
  enfriamiento: 'Enfriamiento',
  rescate: 'Rescate'
};

export const ROUTINES = [
  {
    id: 'calentamiento',
    tag: 'PRE-CLASE',
    name: 'Calentamiento pre-clase',
    durationLabel: '~4 min',
    description: 'Despierta la resonancia y suelta la tensión antes de tu primera clase del día.',
    steps: [
      {
        title: 'Respiración diafragmática (4-2-6)',
        durationSec: 48,
        instruction: 'Inhala 4 s llevando el aire suave hacia el abdomen, sostén 2 s y exhala despacio en 6 s.',
        tip: 'Mantén los hombros bajos y el pecho quieto.',
        audioCue: 'none',
        phases: [
          { key: 'inhale', label: 'Inhala', sec: 4 },
          { key: 'hold', label: 'Sostén', sec: 2 },
          { key: 'exhale', label: 'Exhala', sec: 6 }
        ]
      },
      {
        title: 'Soltura de cuello, hombros y mandíbula',
        durationSec: 45,
        instruction: 'Gira los hombros atrás con suavidad, dibuja medios círculos lentos con el mentón y deja caer la mandíbula.',
        tip: 'Sin forzar el rango: busca sensación de alivio.',
        audioCue: 'none',
        phases: [
          { key: 'inhale', label: 'Eleva suave', sec: 4 },
          { key: 'exhale', label: 'Suelta', sec: 5 }
        ]
      },
      {
        title: 'Humming ligero («mmm»)',
        durationSec: 50,
        instruction: 'Emite una «mmm» suave con labios apenas juntos, sintiendo un ligero cosquilleo en nariz y labios.',
        tip: 'Volumen bajo y cómodo, cero empuje desde la garganta.',
        audioCue: 'hum',
        phases: [
          { key: 'inhale', label: 'Inhala', sec: 3 },
          { key: 'sound', label: 'Mmm…', sec: 7 }
        ]
      },
      {
        title: 'Vibración labial suave («brrr»)',
        durationSec: 45,
        instruction: 'Deja vibrar los labios con un flujo de aire parejo en un tono medio y cómodo.',
        tip: 'Si se corta, apoya suavemente dos dedos en las mejillas.',
        audioCue: 'hum',
        phases: [
          { key: 'inhale', label: 'Inhala', sec: 3 },
          { key: 'sound', label: 'Brrr…', sec: 6 }
        ]
      },
      {
        title: 'Tracto vocal semiocluido',
        durationSec: 52,
        instruction: 'Sopla constante y suave con labios semicerrados en «uuu» o a través de una cañita/sorbete.',
        tip: 'Siente el aire estable y la garganta abierta y libre.',
        audioCue: 'hum',
        phases: [
          { key: 'inhale', label: 'Inhala', sec: 3 },
          { key: 'sound', label: 'Soplo suave', sec: 7 }
        ]
      }
    ]
  },
  {
    id: 'pausa',
    tag: 'ENTRE BLOQUES',
    name: 'Pausa entre bloques',
    durationLabel: '~2 min',
    description: 'Descarga la musculatura laríngea y rehidrata tus pliegues vocales entre sesiones.',
    steps: [
      {
        title: 'Bostezo-suspiro silencioso',
        durationSec: 40,
        instruction: 'Inicia un bostezo suave con boca cerrada y libera el aire en un suspiro silencioso y tibio.',
        tip: 'Observa cómo desciende la laringe y se abre la garganta.',
        audioCue: 'none',
        phases: [
          { key: 'inhale', label: 'Bostezo', sec: 4 },
          { key: 'exhale', label: 'Suspiro', sec: 6 }
        ]
      },
      {
        title: 'Relajación de lengua y hombros',
        durationSec: 40,
        instruction: 'Deja reposar la punta de la lengua detrás de los dientes inferiores mientras aflojas hombros y nuca.',
        tip: 'Despega las muelas entre sí durante toda la pausa.',
        audioCue: 'none',
        phases: [
          { key: 'inhale', label: 'Inhala', sec: 4 },
          { key: 'exhale', label: 'Afloja', sec: 6 }
        ]
      },
      {
        title: 'Pausa de hidratación',
        durationSec: 40,
        instruction: 'Bebe dos o tres sorbos de agua a temperatura ambiente, tragando despacio y en silencio.',
        tip: 'Hidratarte en pequeños sorbos frecuentes protege mucho más.',
        audioCue: 'none',
        phases: [
          { key: 'rest', label: 'Bebe agua', sec: 10 }
        ]
      }
    ]
  },
  {
    id: 'enfriamiento',
    tag: 'POST-JORNADA',
    name: 'Enfriamiento post-jornada',
    durationLabel: '~4 min',
    description: 'Devuelve la voz a su reposo natural tras clases largas o jornadas presenciales.',
    steps: [
      {
        title: 'Deslizamientos descendentes en humming',
        durationSec: 90,
        instruction: 'Empieza una «mmm» suave en un tono cómodo y deslízala lentamente hacia abajo como un suspiro vocal.',
        tip: 'Imagina que la voz cae sin esfuerzo, cada vez más suave.',
        audioCue: 'glide_down',
        phases: [
          { key: 'inhale', label: 'Inhala', sec: 3 },
          { key: 'sound', label: 'Desliza ↓', sec: 7 }
        ]
      },
      {
        title: 'Exhalaciones lentas en «fff / sss»',
        durationSec: 80,
        instruction: 'Inhala tranquilo y suelta el aire muy fino y parejo alternando «fff» y «sss» sin tensión.',
        tip: 'No vacíes hasta quedarte sin aire; termina con calma.',
        audioCue: 'none',
        phases: [
          { key: 'inhale', label: 'Inhala', sec: 4 },
          { key: 'exhale', label: 'Fff / Sss', sec: 8 }
        ]
      },
      {
        title: 'Reposo vocal breve en silencio',
        durationSec: 70,
        instruction: 'Permanece en silencio absoluto respirando por la nariz, con lengua suelta y mandíbula relajada.',
        tip: 'Evita carraspear; si sientes sequedad, toma un sorbo de agua.',
        audioCue: 'none',
        phases: [
          { key: 'inhale', label: 'Inhala', sec: 4 },
          { key: 'rest', label: 'Silencio', sec: 6 }
        ]
      }
    ]
  },
  {
    id: 'rescate',
    tag: 'EXPRESS',
    name: 'Rescate rápido',
    durationLabel: '~1 min',
    description: 'Cuando notas la voz tirante o acelerada y solo tienes un minuto para reequilibrarte.',
    steps: [
      {
        title: '3 ciclos de respiración (4-2-6)',
        durationSec: 36,
        instruction: 'Inhala en 4 s por la nariz, sostén 2 s y exhala muy lento en 6 s soltando el pecho.',
        tip: 'Baja el ritmo antes de volver a hablar.',
        audioCue: 'none',
        phases: [
          { key: 'inhale', label: 'Inhala', sec: 4 },
          { key: 'hold', label: 'Sostén', sec: 2 },
          { key: 'exhale', label: 'Exhala', sec: 6 }
        ]
      },
      {
        title: 'Bostezo-suspiro liberador',
        durationSec: 24,
        instruction: 'Haz dos bostezos suaves seguidos de un suspiro silencioso y bebe un sorbo de agua.',
        tip: 'Retoma la clase un tono más bajo y pausado.',
        audioCue: 'none',
        phases: [
          { key: 'inhale', label: 'Bostezo', sec: 4 },
          { key: 'exhale', label: 'Suspiro', sec: 4 }
        ]
      }
    ]
  }
];

export function getRoutineById(id) {
  return ROUTINES.find((r) => r.id === id) || null;
}
