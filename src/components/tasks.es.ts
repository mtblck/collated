import type { Question, Task, ToolGroup } from './tasks'

/**
 * The task pages in Spanish (#215, ADR 0048), under /es/<slug>/. The app is
 * still in English, so its buttons and settings are named as the app shows
 * them (Export, Page setup). tasks.es.test.ts checks every task has one,
 * with as many steps, notes and questions as the English page.
 */
export type TaskText = Pick<
  Task,
  | 'summary'
  | 'heading'
  | 'title'
  | 'description'
  | 'lead'
  | 'action'
  | 'drop'
  | 'steps'
  | 'notes'
  | 'questions'
>

/** The questions every Spanish task page asks after its own. */
export const QUESTIONS_ES: readonly Question[] = [
  {
    question: '¿Es gratis?',
    answer: 'Sí. No hace falta crear una cuenta, y tu PDF no lleva marca de agua.',
  },
  {
    question: '¿Se suben mis archivos?',
    answer:
      'No. Collated crea el PDF en tu navegador, en este dispositivo. Tus archivos no se envían a ningún sitio, así que nadie más puede verlos.',
  },
  {
    question: '¿Funciona en el teléfono?',
    answer:
      'Sí, con el dedo, en el navegador de iPhone y Android. Puedes añadirlo a tu pantalla de inicio para abrirlo como una app.',
  },
  {
    question: '¿Funciona sin conexión?',
    answer: 'Sí, una vez que Collated se ha cargado: sigue funcionando sin conexión.',
  },
]

export const TASKS_ES: Readonly<Record<string, TaskText>> = {
  'jpg-to-pdf': {
    summary: 'Convierte fotos e imágenes en un solo PDF.',
    heading: 'JPG a PDF',
    title: 'JPG a PDF: convierte fotos e imágenes en un solo PDF',
    description:
      'Convierte JPG, PNG y otras imágenes en un solo PDF en tu navegador. Ordénalas, elige el tamaño de papel y guárdalo. Sin subir nada, sin cuenta, gratis.',
    lead: 'Convierte fotos, capturas de pantalla e imágenes escaneadas en un solo PDF, en el orden que quieras, sin subirlas a ningún sitio.',
    action: 'Elegir imágenes',
    drop: 'Suelta tus imágenes aquí',
    steps: [
      'Elige tus imágenes o suéltalas en la página. Añade todas las que quieras, de una vez.',
      'Arrastra las páginas para ordenarlas. Gira, recorta o endereza cualquiera de ellas.',
      'Elige el tamaño de papel y los márgenes en Page setup, o deja cada página del tamaño de su imagen.',
      'Elige Export. El PDF se guarda donde tu navegador guarda las descargas.',
    ],
    notes: [
      'Los JPEG entran en el PDF tal como son, así que no pierden calidad.',
      'También funcionan PNG, WebP, AVIF, GIF, BMP, TIFF y las fotos HEIC del iPhone.',
      'Las fotos del teléfono entran con la orientación correcta.',
    ],
    questions: [
      {
        question: '¿Qué imágenes puedo usar?',
        answer:
          'JPG, PNG, WebP, AVIF, GIF, BMP, TIFF y fotos HEIC del iPhone. También puedes añadir PDF junto a ellas.',
      },
      {
        question: '¿Pierden calidad mis fotos?',
        answer:
          'No con la calidad de imagen Original: un JPEG que no recortas, filtras ni marcas entra en el PDF tal como es. Una página que cambias se vuelve a dibujar, y una calidad de imagen menor la reduce.',
      },
    ],
  },
  'merge-pdf': {
    summary: 'Une PDF e imágenes en un solo PDF.',
    heading: 'Unir archivos PDF',
    title: 'Unir archivos PDF en uno, en tu navegador',
    description:
      'Une varios PDF, e imágenes, en un solo PDF. Reordena, gira o quita páginas antes de guardar. Funciona en tu navegador: tus archivos nunca se suben.',
    lead: 'Une varios PDF en un solo archivo. Cada página entra por separado, así que puedes ponerlas en cualquier orden y dejar fuera las que no necesites.',
    action: 'Elegir PDF',
    drop: 'Suelta aquí los PDF que quieres unir',
    steps: [
      'Elige los PDF que quieres unir o suéltalos en la página.',
      'Arrastra las páginas para ordenarlas, aunque sean de archivos distintos. Selecciona varias para moverlas, girarlas o quitarlas a la vez.',
      'Si lo necesitas, añade fotos o escaneos entre ellas: también se convierten en páginas.',
      'Elige Export para guardar un solo PDF.',
    ],
    notes: [
      'Las páginas de un PDF quedan tan nítidas como en el original: su texto sigue siendo texto.',
      'Los PDF protegidos con contraseña la piden una vez, y el archivo unido no la necesita.',
      'Los marcadores pueden señalar dónde empieza cada archivo.',
    ],
    questions: [
      {
        question: '¿Puedo unir PDF con fotos o escaneos?',
        answer:
          'Sí. Las fotos y los escaneos también se convierten en páginas, y puedes ponerlos en cualquier lugar entre las páginas del PDF.',
      },
      {
        question: '¿Pierden calidad las páginas?',
        answer:
          'No con la calidad de imagen Original: las páginas de un PDF quedan tan nítidas como en el original, y su texto sigue siendo texto. Una calidad de imagen menor comprime las imágenes que contienen.',
      },
      {
        question: '¿Y un PDF con contraseña?',
        answer: 'Collated te pide la contraseña una vez. El PDF unido no la necesita.',
      },
    ],
  },
  'scan-to-pdf': {
    summary: 'Escanea páginas con la cámara del teléfono.',
    heading: 'Escanear a PDF',
    title: 'Escanea documentos a PDF con tu teléfono',
    description:
      'Escanea una pila de papeles a un PDF con la cámara del teléfono. Las páginas se detectan, recortan y capturan solas. Gratis, sin subir nada.',
    lead: 'Usa la cámara del teléfono para escanear cartas, formularios y recibos en un solo PDF. Collated encuentra el papel, lo recorta y captura cada página cuando mantienes el teléfono quieto.',
    action: 'Empezar a escanear',
    drop: 'Escanea páginas o suelta aquí fotos de ellas',
    steps: [
      'En el teléfono, elige Scan pages y permite el uso de la cámara cuando el navegador lo pida.',
      'Sostén el teléfono sobre una página. Cuando su contorno se queda quieto, la página se captura sola.',
      'Pasa a la siguiente página, y a la siguiente. Elige Done cuando termines.',
      'Revisa las páginas, corrige cualquier recorte y elige Export.',
    ],
    notes: [
      'Los filtros Enhance y B&W hacen que las páginas fotografiadas parezcan escaneadas.',
      'Make text searchable lee el texto en este dispositivo, para que puedas buscarlo y copiarlo.',
      '¿No tienes la cámara a mano? Usa Take photo o elige fotos que ya tomaste.',
    ],
    questions: [
      {
        question: '¿Necesito una app de escáner?',
        answer:
          'No. Collated usa la cámara del teléfono en el navegador, y solo la pide cuando eliges Scan pages.',
      },
      {
        question: '¿Puedo buscar el texto de mis escaneos?',
        answer:
          'Sí. Activa Make text searchable y el texto se lee en este dispositivo, para que puedas buscarlo y copiarlo.',
      },
    ],
  },
  'sign-pdf': {
    summary: 'Firma, rellena y marca casillas en una página.',
    heading: 'Firmar un PDF',
    title: 'Firma un PDF y rellena formularios, gratis y en privado',
    description:
      'Firma un PDF con el dedo, el ratón o una foto de tu firma, y escribe texto, fechas y marcas en formularios. En tu navegador: no se sube nada.',
    lead: 'Pon tu firma en un contrato de alquiler, una carta o un formulario, y rellena las partes donde no se puede escribir; luego guárdalo de nuevo como PDF.',
    action: 'Elegir un PDF para firmar',
    drop: 'Suelta aquí el PDF que quieres firmar',
    steps: [
      'Elige el PDF, o una foto de la página.',
      'Selecciona la página que quieres firmar y elige Sign this page en el panel.',
      'Dibuja tu firma, escribe tu nombre o toma una foto de tu firma en papel. Arrástrala a su sitio.',
      'Añade texto, la fecha de hoy o marcas si el formulario las pide, y elige Export.',
    ],
    notes: [
      'Tu firma puede guardarse en este dispositivo para la próxima vez, y nunca sale de él.',
      'El texto que añades es texto real en el PDF, nítido a cualquier tamaño.',
      'Es una imagen de tu firma, como firmar un papel impreso, no una firma digital con certificado.',
    ],
    questions: [
      {
        question: '¿Es una firma digital?',
        answer:
          'No. Es una imagen de tu firma, como firmar un papel impreso, no una firma digital con certificado.',
      },
      {
        question: '¿Se guarda mi firma?',
        answer:
          'Solo en este dispositivo, y nunca se envía a ningún sitio. Marca Save on this device for next time para conservarla para tu próximo documento. Una firma puesta en una página se guarda con ese documento mientras Keep work after a reload esté activado.',
      },
      {
        question: '¿Puedo poner un sello o un logotipo en una página?',
        answer:
          'Sí. En el mismo editor, Stamp añade Approved, Draft, Paid, Copy, Confidential o tus propias palabras en un marco, con la fecha si quieres, y Picture pone en la página cualquier imagen de tu dispositivo.',
      },
    ],
  },
  'compress-pdf': {
    summary: 'Haz un PDF pesado lo bastante pequeño para enviarlo.',
    heading: 'Comprimir un PDF',
    title: 'Comprimir un PDF: reduce el tamaño de los PDF escaneados',
    description:
      'Haz un PDF pesado lo bastante pequeño para el correo o un formulario. Las imágenes se comprimen y el texto sigue nítido. Sin subir nada.',
    lead: 'Haz un PDF grande lo bastante pequeño para el correo o un formulario de carga. Las imágenes de sus páginas, como los escaneos, se comprimen; su texto sigue nítido y se puede buscar.',
    action: 'Elegir un PDF para comprimir',
    drop: 'Suelta aquí el PDF que quieres comprimir',
    steps: [
      'Elige el PDF o suéltalo en la página. La calidad de imagen se pone en Small.',
      'Si hay un límite estricto, abre Export e indica un tamaño en Keep the file under.',
      'Elige Export. El mensaje dice cuánto ocupa el archivo nuevo.',
    ],
    notes: [
      'Small es 150 ppp: lo adecuado para el correo y las pantallas. Balanced y High conservan más detalle.',
      'Una imagen solo se sustituye cuando así ocupa menos.',
      'Los escaneos en blanco y negro suelen ocupar poco ya, y se quedan como están.',
    ],
    questions: [
      {
        question: '¿Cuánto se reducirá?',
        answer:
          'Depende de las imágenes que contiene. Small es 150 ppp, lo adecuado para el correo y las pantallas. Para apuntar a un tamaño, indícalo en Keep the file under, en Export: Collated prueba pasos más pequeños y avisa si no consigue bajar de él.',
      },
      {
        question: '¿Se verá borroso el texto?',
        answer:
          'El texto de las páginas propias de un PDF sigue nítido y se puede buscar: solo se comprimen las imágenes, y solo cuando así ocupan menos. Las palabras de escaneos y fotos forman parte de la imagen, así que se suavizan al reducirla.',
      },
    ],
  },
  'heic-to-pdf': {
    summary: 'Convierte fotos HEIC del iPhone en un PDF.',
    heading: 'HEIC a PDF',
    title: 'HEIC a PDF: convierte fotos del iPhone a PDF',
    description:
      'Convierte fotos HEIC del iPhone en un solo PDF en cualquier navegador, en Windows, Android o Mac. Ordénalas y guárdalo. Sin subir nada, sin cuenta, gratis.',
    lead: 'El iPhone guarda las fotos en HEIC, un formato que muchos formularios y computadoras no aceptan. Conviértelas en un solo PDF en cualquier navegador, no solo en Safari.',
    action: 'Elegir fotos',
    drop: 'Suelta aquí tus fotos HEIC',
    steps: [
      'Elige tus fotos HEIC o suéltalas en la página. También puedes añadir JPEG y PDF.',
      'Ordénalas y recorta cada una al papel si es la foto de un documento.',
      'Elige Export para guardar un solo PDF.',
    ],
    notes: [
      'Las fotos entran con la orientación correcta.',
      '¿Necesitas imágenes? Export puede guardar cada página como JPG.',
      'El decodificador de HEIC funciona en tu navegador, así que las fotos nunca salen de este dispositivo.',
    ],
    questions: [
      {
        question: '¿Funciona en Windows y Android?',
        answer:
          'Sí, en cualquier navegador actual. El decodificador de HEIC funciona en el navegador, así que no necesitas Safari ni una Mac.',
      },
      {
        question: '¿Puedo obtener JPG en lugar de un PDF?',
        answer: 'Sí. Export puede guardar cada página como JPG.',
      },
    ],
  },
  'pdf-to-jpg': {
    summary: 'Guarda cada página de un PDF como JPG.',
    heading: 'PDF a JPG',
    title: 'PDF a JPG: guarda las páginas de un PDF como imágenes',
    description:
      'Convierte cada página de un PDF en una imagen JPG o PNG, para formularios que no aceptan PDF. Elige las páginas y guárdalas. En tu navegador: no se sube nada.',
    lead: 'Guarda las páginas de un PDF como imágenes, para un formulario de carga o una app que no acepta PDF. Cada imagen es la página exactamente como la muestra el PDF.',
    action: 'Elegir un PDF',
    drop: 'Suelta aquí el PDF que quieres convertir en imágenes',
    steps: [
      'Elige el PDF o suéltalo en la página. Export queda listo para guardar JPG.',
      'Quita las páginas que no necesitas, o selecciona solo las que quieres y elige Selected pages en Export.',
      'Elige PNG si las páginas son sobre todo texto: mantiene cada letra nítida, pero los archivos ocupan más.',
      'Elige Export. Una página se guarda como JPG; varias llegan juntas en un ZIP.',
    ],
    notes: [
      'Las imágenes se dibujan hasta a 300 ppp, según la calidad de imagen de Export.',
      'En el teléfono, Share… puede enviarlas directamente a tus fotos o a otra app.',
      'También puedes añadir fotos, escaneos y otros PDF, que salen como imágenes iguales.',
    ],
    questions: [
      {
        question: '¿Elijo JPG o PNG?',
        answer:
          'JPG para fotos y escaneos: los archivos ocupan menos. PNG para páginas que son sobre todo texto: cada letra queda nítida, pero los archivos ocupan más.',
      },
      {
        question: '¿Qué nitidez tienen las imágenes?',
        answer: 'Hasta 300 ppp, según la calidad de imagen de Export.',
      },
    ],
  },
  'split-pdf': {
    summary: 'Divide un PDF por rangos de páginas o cada pocas páginas.',
    heading: 'Dividir un PDF',
    title: 'Divide un PDF en varios archivos o extrae páginas',
    description:
      'Divide un PDF por rangos de páginas o cada pocas páginas, o guarda solo las páginas que elijas como un PDF nuevo. Gratis, en tu navegador, sin subir nada.',
    lead: 'Separa un PDF largo en archivos más pequeños, o saca las pocas páginas que necesitas, sin subirlo a ningún sitio.',
    action: 'Elegir un PDF para dividir',
    drop: 'Suelta aquí el PDF que quieres dividir',
    steps: [
      'Elige el PDF o suéltalo en la página. Export queda listo para dividir por rangos de páginas.',
      'En Export, escribe los rangos que quieres, como 1-3, 4-10, 11-. La línea de debajo dice qué archivos obtendrás.',
      'O elige Split every few pages para crear un archivo nuevo cada cierto número de páginas.',
      'Elige Export. Varios archivos llegan juntos en un ZIP.',
    ],
    notes: [
      'Para unas pocas páginas en un solo PDF, selecciónalas y elige Selected pages.',
      'Los rangos pueden solaparse e ir en cualquier orden: 11- llega hasta la última página.',
      'Las páginas de un PDF quedan tan nítidas como en el original: su texto sigue siendo texto.',
    ],
    questions: [
      {
        question: '¿Puedo guardar solo unas pocas páginas?',
        answer:
          'Sí. Selecciónalas y elige Selected pages en Export para guardarlas como un solo PDF.',
      },
      {
        question: '¿Cómo salen los archivos?',
        answer: 'Un archivo se guarda como PDF. Varios llegan juntos en un ZIP.',
      },
    ],
  },
  'redact-pdf': {
    summary: 'Tapa datos privados para siempre.',
    heading: 'Tachar (censurar) un PDF',
    title: 'Censurar un PDF: tapa el texto para que desaparezca de verdad',
    description:
      'Tapa números de cuenta y otros datos privados en un PDF o un escaneo. Lo que queda bajo cada recuadro se elimina, no solo se cubre. No se sube nada.',
    lead: 'Oculta un número de cuenta, un número de documento o una dirección antes de enviar un documento. Collated elimina lo que queda bajo cada recuadro, para que no se pueda copiar de debajo.',
    action: 'Elegir un PDF para censurar',
    drop: 'Suelta aquí el PDF que quieres censurar',
    steps: [
      'Elige el PDF, o una foto o un escaneo de la página.',
      'Selecciona la página y elige Black out part of the page… en el panel.',
      'Arrastra un recuadro sobre cada cosa que quieras ocultar. Pellizca para ampliar la letra pequeña. Elige Apply.',
      'Haz lo mismo en cualquier otra página que lo necesite y elige Export.',
    ],
    notes: [
      'Una página de PDF con un recuadro entra como imagen, así que no se puede copiar nada de su texto. Activa Make text searchable para que el resto se pueda buscar.',
      'Solo se elimina lo que queda bajo un recuadro. Un número que aparece en otro sitio necesita su propio recuadro.',
      'El archivo con el que empezaste no cambia.',
    ],
    questions: [
      {
        question: '¿Alguien puede copiar el texto de debajo de un recuadro?',
        answer:
          'No. Lo que queda bajo cada recuadro se elimina, no se cubre: una página de PDF con un recuadro entra como imagen, y Make text searchable deja fuera las palabras bajo los recuadros.',
      },
      {
        question: '¿Cambia mi archivo original?',
        answer: 'No. El archivo con el que empezaste no cambia: guardas uno nuevo.',
      },
    ],
  },
  'redaction-check': {
    summary: 'Encuentra texto aún oculto bajo recuadros negros.',
    heading: 'Revisar un PDF censurado en busca de texto oculto',
    title: 'Revisor de censura: encuentra texto aún oculto en un PDF',
    description:
      'Encuentra en un PDF texto bajo recuadros negros, del color de la página o marcado para censurar sin eliminar, y táchalo para siempre. Sin subir nada.',
    lead: 'Un recuadro negro dibujado sobre el texto de un PDF a menudo deja el texto debajo, donde cualquiera puede copiarlo. Collated encuentra ese texto, página por página, y lo tacha para siempre.',
    action: 'Elegir un PDF para revisar',
    drop: 'Suelta aquí el PDF que quieres revisar',
    steps: [
      'Elige el PDF. La revisión empieza en cuanto entran sus páginas.',
      'Lee lo que encontró en cada página: texto bajo un recuadro, texto que no se ve o texto marcado para tachar que nunca se eliminó.',
      'Elige Black out what was found para poner un recuadro sobre cada sitio.',
      'Elige Export para guardar una copia en la que ese texto ya no está.',
    ],
    notes: [
      'La revisión dibuja cada página tal como se ve y busca cada palabra que contiene el PDF; se informa de cada palabra que no se ve. No se envía nada.',
      'Una página con un recuadro de censura entra en tu PDF como imagen, así que no se puede copiar nada de su texto. Activa Make text searchable para que el resto se pueda buscar.',
      'Puedes volver a revisar cuando quieras desde el menú More: Check for hidden text.',
      'Las fotos y los escaneos solo contienen lo que se ve, así que solo se revisan las páginas de PDF. El archivo con el que empezaste no cambia.',
    ],
    questions: [
      {
        question: '¿Por qué sigue habiendo texto bajo un recuadro negro?',
        answer:
          'Muchos editores dibujan el recuadro encima de la página y dejan las palabras debajo, en el archivo. La página parece censurada, pero el texto todavía se puede seleccionar, copiar o buscar.',
      },
      {
        question: '¿Se sube mi PDF para revisarlo?',
        answer:
          'No. La revisión funciona en tu navegador, en tu dispositivo. Ni el archivo ni lo que encuentra se envían a ningún sitio.',
      },
      {
        question: '¿Lo encuentra todo?',
        answer:
          'Encuentra el texto que contiene el PDF y que no se ve en la página: bajo un recuadro, del mismo color que la página, cortado o marcado para tachar. No puede ver dentro de las imágenes, así que un recuadro dibujado sobre un escaneo puede dejar todo el escaneo debajo, y no ve el texto colocado fuera de los bordes de la página. Para ir sobre seguro, tacha lo importante con Collated, que elimina lo que queda bajo cada recuadro.',
      },
    ],
  },
  'ocr-pdf': {
    summary: 'Busca y copia las palabras de las páginas escaneadas.',
    heading: 'Hacer buscables los escaneos (OCR)',
    title: 'OCR: convierte escaneos y fotos en un PDF con texto buscable',
    description:
      'Convierte fotos y escaneos en un PDF cuyo texto puedes buscar y copiar. Se lee en tu dispositivo, en español y otros 30 idiomas. Sin subir nada.',
    lead: 'Convierte fotos y escaneos de cartas, recibos y formularios en un PDF cuyo texto puedes buscar y copiar. El texto se lee en tu dispositivo, no en un servidor.',
    action: 'Elegir escaneos o fotos',
    drop: 'Suelta aquí tus escaneos o fotos',
    steps: [
      'Elige tus escaneos o fotos, o suéltalos en la página. Make text searchable queda activado.',
      'Recorta cada foto al papel y endereza cualquier página que esté de lado.',
      'En Export, elige el idioma en que está escrito el texto.',
      'Elige Export. Se lee cada página, unos segundos por página, y el texto entra en el PDF de forma invisible, bajo la imagen.',
    ],
    notes: [
      'La primera vez descarga los datos de reconocimiento del idioma, hasta unos 4 MB, desde el propio sitio de Collated.',
      'Las páginas de un PDF que ya tiene texto conservan el suyo. Un PDF de imágenes escaneadas, sin texto, se lee como tus fotos.',
      'El texto reconocido puede tener errores, y cualquiera que tenga el archivo puede buscarlo y copiarlo.',
    ],
    questions: [
      {
        question: '¿Qué idiomas puede leer?',
        answer:
          'Inglés y otros 30, entre ellos español, árabe, hebreo, persa, ruso, chino, japonés y coreano. Elige el idioma en Export.',
      },
      {
        question: '¿Se descarga algo?',
        answer:
          'La primera vez, el lector de texto y los datos del idioma llegan desde el propio sitio de Collated, unos pocos megabytes; Export indica cuánto, aproximadamente. Tus escaneos nunca se envían.',
      },
    ],
  },
  'password-protect-pdf': {
    summary: 'Añade una contraseña para abrir el PDF.',
    heading: 'Proteger un PDF con contraseña',
    title: 'Protege un PDF con contraseña: ciérralo con una clave',
    description:
      'Protege un PDF con contraseña y cifrado AES-256, para que solo quien tú digas pueda abrirlo. En tu navegador: ni tus archivos ni tu contraseña se suben.',
    lead: 'Cierra un PDF para que solo se abra con contraseña, antes de enviar por correo un extracto bancario o una copia de tu pasaporte.',
    action: 'Elegir un PDF para proteger',
    drop: 'Suelta aquí el PDF que quieres proteger',
    steps: [
      'Elige el PDF, o las fotos y escaneos que quieres poner en él.',
      'Abre Export y escribe una contraseña en Password to open. Show muestra lo que escribiste.',
      'Elige Export locked PDF.',
      'Envía la contraseña por separado, no en el mismo correo que el archivo.',
    ],
    notes: [
      'El PDF se cifra con AES-256 y se abre en cualquier lector de PDF al dar la contraseña.',
      'La contraseña no se guarda en ningún sitio. Si la pierdes, el archivo no se puede abrir.',
      'El nombre del archivo y su número de páginas no quedan ocultos.',
    ],
    questions: [
      {
        question: '¿Qué tan segura es la protección?',
        answer:
          'El PDF se cifra con AES-256 y se abre en cualquier lector de PDF actual al dar la contraseña.',
      },
      {
        question: '¿Y si olvido la contraseña?',
        answer:
          'El archivo no se puede abrir. La contraseña no se guarda en ningún sitio, así que nadie puede recuperarla.',
      },
    ],
  },
  'watermark-pdf': {
    summary: 'Indica en cada página para quién es una copia.',
    heading: 'Poner marca de agua a un PDF',
    title: 'Pon una marca de agua a un PDF o a una copia de tu identificación',
    description:
      'Pon un texto como «Copia solo para el Banco X» sobre un PDF, una identificación o una factura, para que no se reutilice. Gratis, sin subir nada.',
    lead: 'Indica para quién es una copia sobre tu pasaporte, una factura o un recibo de sueldo, para que no se pueda hacer pasar por otra cosa.',
    action: 'Elegir un PDF o fotos',
    drop: 'Suelta aquí el PDF o las fotos para la marca de agua',
    steps: [
      'Elige el PDF, o fotos del documento.',
      'Abre Export y escribe la marca de agua, como Copia solo para el Banco X. Add date pone la fecha de hoy detrás.',
      'Elige dónde va, su tamaño, color y opacidad. Las páginas la muestran tal como se imprimirá.',
      'Elige Export.',
    ],
    notes: [
      'Burn into image pages la dibuja dentro de fotos y escaneos, así que no queda una copia limpia debajo.',
      'Puede ir en todas las páginas o solo en las que selecciones.',
      'Su fuente cubre casi todas las letras latinas, como é, ñ, ß y å. Otras, como Ł o el cirílico, solo pueden dibujarse dentro de las páginas de imagen.',
    ],
    questions: [
      {
        question: '¿Puede ir solo en algunas páginas?',
        answer: 'Sí. Puede ir en todas las páginas o solo en las que selecciones.',
      },
      {
        question: '¿Se puede quitar la marca de agua de una foto?',
        answer:
          'No si activas Burn into image pages: se dibuja dentro de fotos y escaneos, así que no queda una copia limpia debajo.',
      },
    ],
  },
  'pdf-booklet': {
    summary: 'Imprime las páginas plegadas como un cuadernillo.',
    heading: 'Imprimir un PDF como cuadernillo',
    title: 'Imprime un PDF como un cuadernillo para plegar y grapar',
    description:
      'Pon las páginas de un PDF en orden de cuadernillo, dos por cara, listas para imprimir a doble cara, plegar y grapar. También pósteres. Sin subir nada.',
    lead: 'Convierte un PDF en un cuadernillo: dos páginas por cara, en el orden que sale bien al imprimir por ambas caras, plegar las hojas y graparlas.',
    action: 'Elegir un PDF',
    drop: 'Suelta aquí el PDF que quieres imprimir como cuadernillo',
    steps: [
      'Elige el PDF o suéltalo en la página. Export queda listo para imprimir un cuadernillo.',
      'En Export, en Print as, elige el papel (Paper) en el que vas a imprimir.',
      'Elige Export e imprime el PDF a doble cara, volteando por el borde corto.',
      'Apila las hojas, dóblalas por la mitad y grápalas por el pliegue.',
    ],
    notes: [
      'Se añaden páginas en blanco al final hasta llegar a un múltiplo de cuatro.',
      'Cada página se reduce para caber en media hoja: páginas A4 en papel A4 salen en A5.',
      'Poster, en Print as, amplía una página en varias hojas.',
    ],
    questions: [
      {
        question: '¿Cómo lo imprimo?',
        answer:
          'Imprime el PDF a doble cara, volteando por el borde corto. Luego apila las hojas, dóblalas y grápalas por el pliegue.',
      },
      {
        question: '¿Y si las páginas no llenan el cuadernillo?',
        answer: 'Se añaden páginas en blanco al final hasta llegar a un múltiplo de cuatro.',
      },
    ],
  },
  'pdf-to-pdfa': {
    summary: 'Guarda una copia PDF/A para conservarla durante años.',
    heading: 'Convertir a PDF/A',
    title: 'Convierte a PDF/A para archivar y presentar ante tribunales',
    description:
      'Guarda PDF, escaneos y fotos como PDF/A, el formato de archivo que piden los tribunales y los registros. Gratis, en tu navegador y sin subir nada.',
    lead: 'Guarda documentos como PDF/A, el tipo de PDF que piden los tribunales, las administraciones y los registros. Se abre y se imprime igual en cualquier lector, durante décadas.',
    action: 'Elegir archivos',
    drop: 'Suelta aquí los archivos que quieres convertir',
    steps: [
      'Elige los PDF, escaneos o fotos, o suéltalos en la página. PDF/A queda activado.',
      'En Export, activa Make text searchable para que las palabras se puedan buscar.',
      'Elige Export PDF/A.',
    ],
    notes: [
      'Crea PDF/A-2b, que aceptan la mayoría de los archivos y tribunales.',
      'Las páginas de los PDF que añades se convierten en imágenes de sí mismas, dibujadas a unos 300 ppp.',
      'Un archivo PDF/A no puede tener contraseña, porque un archivo debe abrirse sin ella.',
    ],
    questions: [
      {
        question: '¿Qué tipo de PDF/A crea?',
        answer:
          'PDF/A-2b, que aceptan la mayoría de los archivos, tribunales y registros. Comprueba antes si el tuyo pide otro tipo, como PDF/A-1b.',
      },
      {
        question: '¿Un PDF/A puede tener contraseña?',
        answer: 'No. Un archivo debe abrirse sin ella, así que los PDF/A nunca se protegen.',
      },
    ],
  },
  'rotate-pdf': {
    summary: 'Pon derechas las páginas que están de lado.',
    heading: 'Girar un PDF',
    title: 'Gira las páginas de un PDF y guárdalas en la posición correcta',
    description:
      'Pon derechas las páginas y escaneos de un PDF que están de lado o al revés, una o todas, y guarda el PDF. En tu navegador: no se sube nada.',
    lead: 'Pon derechas las páginas que están de lado o al revés, de una en una o todas juntas, y guarda el PDF para que se queden así.',
    action: 'Elegir un PDF para girar',
    drop: 'Suelta aquí el PDF que quieres girar',
    steps: [
      'Elige el PDF o suéltalo en la página.',
      'Selecciona una página y elige Left o Right en Rotate, en su panel. Selecciona varias antes para girarlas juntas.',
      'O, en el menú More, elige Rotate all pages, o Auto-rotate pages para girar las que están mal leyendo su texto.',
      'Elige Export para guardar el PDF.',
    ],
    notes: [
      'Las páginas de un PDF conservan su texto como texto al girarlas.',
      'Straighten inclina un escaneo torcido hasta 45°, y Auto-straighten encuentra el ángulo por ti.',
      'Cada giro es un paso de Undo.',
    ],
    questions: [
      {
        question: '¿Puede girar solo las páginas que están mal?',
        answer:
          'Sí. Auto-rotate pages, en el menú More, lee el texto de cada página y gira las que están al revés o de lado. Las páginas con poco texto, como las fotos, se dejan para que las gires tú.',
      },
      {
        question: '¿Se descarga algo para Auto-rotate?',
        answer:
          'La primera vez llegan unos 6 MB de datos de lectura de texto desde el propio sitio de Collated. Tus páginas nunca se envían.',
      },
    ],
  },
  'organize-pdf': {
    summary: 'Mueve, elimina y añade páginas.',
    heading: 'Reordenar y eliminar páginas de un PDF',
    title: 'Reordena, elimina y organiza las páginas de un PDF',
    description:
      'Arrastra las páginas de un PDF a un orden nuevo, quita las que sobran y guárdalo. Con varios PDF y fotos a la vez. En tu navegador: sin subir nada.',
    lead: 'Pon las páginas de un PDF en el orden correcto y quita las que no necesitas, arrastrándolas, y vuelve a guardarlo.',
    action: 'Elegir un PDF',
    drop: 'Suelta aquí el PDF que quieres reordenar',
    steps: [
      'Elige el PDF o suéltalo en la página. Añade más PDF o fotos si van con él.',
      'Arrastra las páginas por su asa para reordenarlas, o usa Move page earlier y Move page later.',
      'Selecciona una página y elige Remove para quitarla. Selecciona varias para quitarlas juntas.',
      'Elige Export para guardar el PDF nuevo.',
    ],
    notes: [
      'Undo recupera una página eliminada o el orden anterior.',
      'El menú More puede invertir el orden, u ordenar por nombre de archivo o por fecha de la foto.',
      'Con el teclado: toma una página con Espacio, muévela con las flechas y suéltala con Espacio.',
    ],
    questions: [
      {
        question: '¿Puedo seleccionar varias páginas a la vez?',
        answer:
          'Sí. En un teléfono o tableta, toca Select y luego cada página. Con el ratón, Mayús-clic elige un tramo de páginas y Ctrl-clic (⌘ en Mac) añade una.',
      },
      {
        question: '¿Pierden calidad las páginas?',
        answer:
          'No con la calidad de imagen Original: las páginas de un PDF quedan tan nítidas como en el original, y su texto sigue siendo texto.',
      },
    ],
  },
  'extract-pdf-pages': {
    summary: 'Guarda solo las páginas que elijas como un PDF nuevo.',
    heading: 'Extraer páginas de un PDF',
    title: 'Extrae páginas de un PDF en un PDF nuevo',
    description:
      'Elige las páginas que necesitas de un PDF y guarda solo esas como un PDF nuevo, en su orden. Gratis, en tu navegador y sin subir nada.',
    lead: 'Saca las pocas páginas que necesitas de un PDF largo, como un extracto de todo un año de ellos, y guárdalas en un PDF propio.',
    action: 'Elegir un PDF',
    drop: 'Suelta aquí el PDF del que quieres sacar páginas',
    steps: [
      'Elige el PDF o suéltalo en la página.',
      'Selecciona las páginas que quieres: en el teléfono, toca Select y luego cada página; con el ratón, Ctrl-clic (⌘ en Mac) o Mayús-clic.',
      'Abre Export y elige Selected pages.',
      'Elige Export. Obtienes un PDF solo con esas páginas, en el orden del documento.',
    ],
    notes: [
      'El PDF con el que empezaste no cambia.',
      'Para cortar un PDF en varios archivos, consulta Dividir un PDF.',
      'Las páginas de un PDF quedan tan nítidas como en el original: su texto sigue siendo texto.',
    ],
    questions: [
      {
        question: '¿Las páginas pueden venir de distintos PDF?',
        answer:
          'Sí. Añade todos los PDF, selecciona las páginas que quieres de cada uno y se guardan juntas en un solo archivo.',
      },
      {
        question: '¿Puedo cambiar su orden antes?',
        answer:
          'Sí. Arrástralas al orden que quieras antes de exportar: las páginas seleccionadas se guardan en el orden del documento.',
      },
    ],
  },
  'add-page-numbers': {
    summary: 'Numera las páginas de un PDF.',
    heading: 'Añadir números de página a un PDF',
    title: 'Añade números de página a un PDF',
    description:
      'Numera las páginas de un PDF abajo o arriba, empezando por cualquier número, y guárdalo. Gratis, en tu navegador y sin subir nada.',
    lead: 'Numera cada página de un PDF, un escaneo o un montón de fotos, para que una copia impresa se pueda volver a ordenar.',
    action: 'Elegir un PDF',
    drop: 'Suelta aquí el PDF que quieres numerar',
    steps: [
      'Elige el PDF, o las fotos y escaneos que quieres poner en él.',
      'Abre Export y activa Page numbers.',
      'Elige dónde van: abajo al centro, abajo a la derecha o arriba a la derecha, y el número por el que empiezan.',
      'Elige Export.',
    ],
    notes: [
      'Los números son texto real en el PDF, nítidos a cualquier tamaño.',
      'Al dividir un PDF, cada archivo puede empezar de nuevo por el primer número o continuar.',
      'Los números de página también aparecen en las imágenes, si guardas las páginas como JPG o PNG.',
    ],
    questions: [
      {
        question: '¿La numeración puede empezar por un número distinto de 1?',
        answer: 'Sí. Indica el primer número en Export, y las páginas siguen contando desde ahí.',
      },
      {
        question: '¿Puedo añadir un encabezado, un pie de página o números Bates?',
        answer:
          'Sí. Header and footer, en Export, pone texto arriba o abajo de cada página, como «Página {page} de {pages}», y los números Bates marcan cada página con un prefijo y un número con ceros a la izquierda, como ABC000001, que sigue contando entre archivos divididos.',
      },
      {
        question: '¿Puedo numerar solo algunas páginas?',
        answer:
          'Cada página del archivo lleva número. Para numerar solo una parte de un documento, guarda esas páginas por separado con Selected pages.',
      },
    ],
  },
  'unlock-pdf': {
    summary: 'Quita una contraseña que conoces.',
    heading: 'Desbloquear un PDF',
    title: 'Desbloquea un PDF: quita su contraseña',
    description:
      'Quita la contraseña de un PDF que puedes abrir, para que se abra sin ella. Escribe la contraseña una vez, en tu navegador: ni ella ni el archivo se suben.',
    lead: 'Guarda un PDF protegido con contraseña, como un extracto bancario o un recibo de nómina, como una copia que se abre sin contraseña. Necesitas la contraseña una vez.',
    action: 'Elegir un PDF protegido',
    drop: 'Suelta aquí el PDF protegido',
    steps: [
      'Elige el PDF o suéltalo en la página.',
      'Collated te pide su contraseña. Escríbela y elige Open.',
      'Elige Export. El PDF nuevo se abre sin contraseña.',
    ],
    notes: [
      'Solo funciona con un PDF cuya contraseña conoces. No adivina ni rompe contraseñas.',
      'Los PDF que solo impiden editar o imprimir se abren sin preguntar y se guardan sin esos límites.',
      'La contraseña se usa una vez, en este dispositivo, y luego se olvida.',
    ],
    questions: [
      {
        question: '¿Se guarda en algún sitio la copia desbloqueada?',
        answer:
          'Mientras Keep work after a reload esté activado, tu trabajo, páginas desbloqueadas incluidas, se guarda en este dispositivo hasta que empieces de nuevo. La contraseña en sí nunca se guarda.',
      },
      {
        question: '¿Puedo ponerle una contraseña nueva?',
        answer: 'Sí. Escribe una en Password to open, en Export, antes de guardar.',
      },
    ],
  },
  'flatten-pdf': {
    summary: 'Haz que los formularios rellenados y los sellos formen parte de la página.',
    heading: 'Aplanar un PDF',
    title: 'Aplana un PDF: integra en la página las respuestas y los comentarios',
    description:
      'Aplana formularios rellenados, sellos y comentarios en la página, para que no se puedan cambiar y se vean igual en todas partes. Sin subir nada.',
    lead: 'Fija en la página las respuestas de un formulario, los sellos, las firmas y los resaltados, para que se vean igual en cualquier lector y ya no se puedan editar.',
    action: 'Elegir un PDF para aplanar',
    drop: 'Suelta aquí el PDF que quieres aplanar',
    steps: [
      'Elige el PDF o suéltalo en la página.',
      'Revisa las páginas: las respuestas del formulario y los comentarios se ven tal como se guardarán.',
      'Elige Export. Cada página se guarda tal como se ve, sin nada que editar.',
    ],
    notes: [
      'Las respuestas de formularios, los sellos, las firmas y los resaltados se dibujan en la página tal como se ven.',
      'Los datos de formulario que hay detrás, el texto de los comentarios, los adjuntos y los scripts quedan fuera.',
      'El texto propio de la página sigue siendo texto, así que se puede buscar y copiar, salvo en una página con una capa oculta, que se guarda como imagen de lo que ves.',
    ],
    questions: [
      {
        question: '¿Podré seguir rellenando el formulario después?',
        answer:
          'No. Para eso sirve aplanar: las respuestas pasan a formar parte de la página. Guarda el original por si necesitas cambiarlas.',
      },
      {
        question: '¿Puedo rellenar aquí un formulario antes?',
        answer:
          'Puedes escribir texto, fechas y marcas en cualquier página con Sign this page, pero no en los campos propios del formulario. Rellénalos primero en tu lector de PDF y luego aplánalo aquí.',
      },
    ],
  },
  'remove-pdf-metadata': {
    summary: 'Guarda una copia sin datos ocultos.',
    heading: 'Quitar datos ocultos de un PDF',
    title: 'Quita los metadatos, los datos ocultos y la ubicación de las fotos de un PDF',
    description:
      'Guarda una copia limpia de un PDF o de fotos sin autor, programa, comentarios, adjuntos ni la ubicación GPS de las fotos. Sin subir nada.',
    lead: 'Los archivos llevan más de lo que ves: quién los hizo, con qué, comentarios, adjuntos y, en las fotos del teléfono, dónde se tomaron. Guarda una copia solo con lo que se ve en la página.',
    action: 'Elegir archivos para limpiar',
    drop: 'Suelta aquí los archivos que quieres limpiar',
    steps: [
      'Elige el PDF o las fotos, o suéltalos en la página.',
      'Se abre un informe con lo que lleva cada archivo además de lo que se ve, como el autor, los comentarios o dónde se tomó una foto, y lo que tiene en su lugar la copia nueva.',
      'Revisa las páginas: lo que ves es lo que se guardará.',
      'En Export, ponle un título al archivo en Title & filename y, si quieres, un autor, un asunto o palabras clave en Author, subject and keywords, o déjalos vacíos.',
      'Elige Export para guardar la copia limpia.',
    ],
    notes: [
      'Las fotos pierden los datos de la cámara, la hora y la ubicación GPS; la imagen en sí no cambia.',
      'De los PDF quedan fuera los metadatos del original, el texto de los comentarios, los adjuntos, los scripts y los datos de formulario.',
      'El archivo nuevo nombra a Collated como la herramienta que lo creó, con la fecha pero sin la hora.',
      'Puedes volver a abrir el informe cuando quieras desde el menú More: What’s hidden in your files.',
    ],
    questions: [
      {
        question: '¿Qué dice todavía de sí mismo el archivo nuevo?',
        answer:
          'Solo el título, el autor, el asunto y las palabras clave que escribiste en Export, si los hay, «Collated» como la herramienta que lo creó y la fecha en que se creó, sin la hora.',
      },
      {
        question: '¿Queda algo fuera de la página?',
        answer:
          'Lo que una página de PDF dibuja fuera de su área visible sigue ahí, recortado, como en el original. Para quitar algo de la propia página, tápalo.',
      },
    ],
  },
  'pdf-to-png': {
    summary: 'Guarda cada página de un PDF como PNG.',
    heading: 'PDF a PNG',
    title: 'PDF a PNG: guarda las páginas de un PDF como imágenes nítidas',
    description:
      'Convierte cada página de un PDF en una imagen PNG nítida, para un formulario, una presentación o una app que no acepta PDF. Sin subir nada.',
    lead: 'Guarda las páginas de un PDF como imágenes PNG, que mantienen el texto y las líneas perfectamente nítidos. Cada imagen es la página exactamente como la muestra el PDF.',
    action: 'Elegir un PDF',
    drop: 'Suelta aquí el PDF que quieres convertir en PNG',
    steps: [
      'Elige el PDF o suéltalo en la página. Export queda listo para guardar PNG.',
      'Quita las páginas que no necesitas, o selecciona solo las que quieres y elige Selected pages en Export.',
      'Elige Export. Una página se guarda como PNG; varias llegan juntas en un ZIP.',
    ],
    notes: [
      'Las imágenes se dibujan hasta a 300 ppp, según la calidad de imagen de Export.',
      'Los archivos PNG ocupan más que los JPG. Para fotos y escaneos, JPG suele ser mejor.',
      'En el teléfono, Share… puede enviarlas directamente a tus fotos o a otra app.',
    ],
    questions: [
      {
        question: '¿Elijo PNG o JPG?',
        answer:
          'PNG para páginas que son sobre todo texto o dibujos: cada borde queda nítido. JPG para fotos y escaneos: los archivos ocupan mucho menos.',
      },
      {
        question: '¿Las imágenes son transparentes?',
        answer:
          'No. Cada imagen es la página entera, con su papel blanco, tal como la muestra el PDF.',
      },
    ],
  },
  'scan-double-sided': {
    summary: 'Pon anversos y reversos en el orden correcto.',
    heading: 'Escanear páginas a doble cara',
    title: 'Ordena escaneos a doble cara: anversos y reversos',
    description:
      '¿Escaneaste los anversos y luego los reversos? Intercálalos en orden en un paso, con los reversos invertidos si hace falta. Gratis, sin subir nada.',
    lead: 'Un escáner que hace una cara cada vez te da un montón de anversos y otro de reversos. Collated los vuelve a intercalar: anverso 1, reverso 1, anverso 2, reverso 2.',
    action: 'Elegir los escaneos',
    drop: 'Suelta aquí los anversos y los reversos',
    steps: [
      'Elige los anversos y luego los reversos: dos PDF, dos tandas de fotos o un archivo con todos los anversos primero.',
      'En el menú More, elige Interleave fronts and backs…',
      'Deja activado Backs are in reverse order si diste la vuelta al montón para escanear los reversos. Elige Interleave.',
      'Quita los reversos en blanco, revisa el orden y elige Export.',
    ],
    notes: [
      'Si un montón tiene más páginas, las que sobran van al final.',
      'Collated puede marcar las páginas en blanco de los escaneos reales, para que las quites juntas.',
      'Es un solo paso, así que Undo deja las páginas como estaban.',
    ],
    questions: [
      {
        question: '¿Por qué están invertidos los reversos?',
        answer:
          'Al dar la vuelta al montón y escanearlo otra vez, el último reverso sale primero. Esa opción los pone en el orden correcto.',
      },
      {
        question: '¿Puedo intercalar solo algunas páginas?',
        answer:
          'Sí. Selecciona antes dos grupos de páginas y solo esos se intercalan; el resto se queda donde está.',
      },
    ],
  },
  'crop-document-photo': {
    summary: 'Recorta y endereza la foto de una página.',
    heading: 'Recortar la foto de un documento',
    title: 'Recorta y endereza la foto de un documento y guárdala como PDF',
    description:
      'Recorta la foto de una página hasta los bordes del papel y enderézala para que parezca escaneada; luego guárdala como PDF. Sin subir nada.',
    lead: 'La foto de una página tomada en ángulo tiene la mesa alrededor y sale torcida. Arrastra sus esquinas sobre el papel y Collated la aplana en una página recta, como escaneada.',
    action: 'Elegir fotos',
    drop: 'Suelta aquí tus fotos',
    steps: [
      'Elige tus fotos o suéltalas en la página.',
      'Selecciona una página y elige Crop to the page…: Collated busca el papel y le pone las esquinas.',
      'Arrastra cualquier esquina que no encaje hasta la esquina del papel y elige Apply crop.',
      'Con varias fotos, Auto-crop all pages las recorta todas a la vez. Luego elige Export.',
    ],
    notes: [
      'Pellizca con dos dedos para ampliar y colocar una esquina con precisión.',
      'Enhance o B&W hacen que la página recortada parezca escaneada.',
      'Las páginas de un PDF no se pueden recortar: se copian tal como son.',
    ],
    questions: [
      {
        question: '¿Y si no encuentra el papel?',
        answer:
          'Las esquinas empiezan en las esquinas de la foto entera, y tú las arrastras sobre el papel. No se recorta nada hasta que eliges Apply crop.',
      },
      {
        question: '¿Puedo deshacer el recorte?',
        answer: 'Sí. Remove crop recupera la foto entera, y Undo también funciona.',
      },
    ],
  },
  'png-to-pdf': {
    summary: 'Convierte capturas e imágenes PNG en un PDF.',
    heading: 'PNG a PDF',
    title: 'PNG a PDF: convierte capturas de pantalla e imágenes en un solo PDF',
    description:
      'Convierte capturas de pantalla e imágenes PNG en un solo PDF en tu navegador, sin perder calidad. Ordénalas y guárdalo. Sin subir nada, sin cuenta, gratis.',
    lead: 'Convierte capturas de pantalla, diagramas y otras imágenes PNG en un solo PDF, tan nítidas como son, sin subirlas a ningún sitio.',
    action: 'Elegir PNG',
    drop: 'Suelta aquí tus imágenes PNG',
    steps: [
      'Elige tus imágenes PNG o suéltalas en la página. También puedes añadir JPEG, PDF y otras imágenes.',
      'Arrastra las páginas para ordenarlas y recorta cualquier captura a la parte que necesitas.',
      'Elige el tamaño de papel en Page setup, o deja cada página del tamaño de su imagen.',
      'Elige Export para guardar un solo PDF.',
    ],
    notes: [
      'La mayoría de los PNG entran en el PDF tal como son, así que el texto de una captura sigue nítido.',
      'Las zonas transparentes salen blancas, como el papel.',
      'Los PNG de 16 bits y entrelazados se convierten una vez.',
    ],
    questions: [
      {
        question: '¿Pierden calidad mis capturas?',
        answer:
          'No con la calidad de imagen Original: un PNG que no recortas, filtras ni marcas entra en el PDF tal como es, así que su texto sigue nítido. Una calidad de imagen menor lo reduce.',
      },
      {
        question: '¿Puedo poner varias capturas en una página?',
        answer:
          'Sí. Selecciónalas y, en Combine, elige 2 per page o 4 per page. Cada una ocupa una parte igual de la página.',
      },
    ],
  },
  'tiff-to-pdf': {
    summary: 'Convierte TIFF de escáner y fax en un PDF.',
    heading: 'TIFF a PDF',
    title: 'TIFF a PDF: convierte escaneos y faxes de varias páginas a PDF',
    description:
      'Convierte escaneos y faxes TIFF de varias páginas en un PDF en tu navegador, con todas las páginas en orden y ocupando poco. Sin subir nada.',
    lead: 'Los escáneres, las fotocopiadoras y los faxes suelen guardar TIFF, que mucha gente no puede abrir. Conviértelos en un PDF que cualquiera puede abrir, con todas las páginas en orden.',
    action: 'Elegir TIFF',
    drop: 'Suelta aquí tus archivos TIFF',
    steps: [
      'Elige tus archivos TIFF o suéltalos en la página. Cada página de un TIFF de varias páginas se convierte en una página.',
      'Mueve, gira o quita páginas, y añade otros escaneos o PDF si lo necesitas.',
      'Elige Export para guardar un solo PDF.',
    ],
    notes: [
      'Las páginas en blanco y negro, como los faxes, siguen en blanco y negro, así que el PDF ocupa poco.',
      'Con Match image en Page setup, cada página sale del tamaño del papel que se escaneó.',
      'Hasta 500 páginas por archivo. Las páginas en escala de grises y en color se convierten una vez.',
    ],
    questions: [
      {
        question: '¿Lee todas las páginas de un TIFF de varias páginas?',
        answer:
          'Sí, en orden, hasta 500 páginas por archivo. Funciona en todos los navegadores, también en Safari, que por sí solo muestra solo la primera página.',
      },
      {
        question: '¿Puedo hacer buscable el texto escaneado?',
        answer:
          'Sí. Activa Make text searchable en las opciones de Export, y las palabras de cada página se leen en tu dispositivo y se guardan en el PDF.',
      },
    ],
  },
  'webp-to-pdf': {
    summary: 'Convierte imágenes WebP de la web en un PDF.',
    heading: 'WebP a PDF',
    title: 'WebP a PDF: convierte imágenes WebP en un solo PDF',
    description:
      'Convierte imágenes WebP, el formato que guardan muchos sitios web, en un solo PDF en tu navegador. Ordénalas y guárdalo. Sin subir nada, sin cuenta, gratis.',
    lead: 'Las imágenes guardadas de sitios web suelen ser WebP, un formato que muchos formularios e impresoras no aceptan. Conviértelas en un solo PDF, en el orden que quieras.',
    action: 'Elegir imágenes WebP',
    drop: 'Suelta aquí tus imágenes WebP',
    steps: [
      'Elige tus imágenes WebP o suéltalas en la página. También puedes añadir otras imágenes y PDF.',
      'Arrastra las páginas para ordenarlas y recorta o gira cualquiera de ellas.',
      'Elige Export para guardar un solo PDF.',
    ],
    notes: [
      'Un PDF no puede contener WebP, así que cada imagen se convierte una vez, en alta calidad.',
      'Las zonas transparentes salen blancas, como el papel.',
      'Un WebP animado da su primer fotograma.',
    ],
    questions: [
      {
        question: '¿Por qué se convierte mi WebP?',
        answer:
          'Un PDF no puede contener imágenes WebP, así que cada una se convierte una vez, al entrar. A tamaño normal no notarás la diferencia.',
      },
      {
        question: '¿Puedo obtener PNG o JPG en lugar de un PDF?',
        answer: 'Sí. Export puede guardar cada página como JPG o PNG.',
      },
    ],
  },
  'avif-to-pdf': {
    summary: 'Convierte imágenes AVIF en un PDF.',
    heading: 'AVIF a PDF',
    title: 'AVIF a PDF: convierte imágenes AVIF en un solo PDF',
    description:
      'Convierte imágenes AVIF en un solo PDF en tu navegador. Ordénalas, elige el tamaño de papel y guárdalo. Sin subir nada, sin cuenta, gratis.',
    lead: 'AVIF es un formato de imagen más reciente, de teléfonos, cámaras y sitios web, que la mayoría de los formularios no aceptan. Convierte tus imágenes AVIF en un solo PDF que cualquiera puede abrir.',
    action: 'Elegir imágenes AVIF',
    drop: 'Suelta aquí tus imágenes AVIF',
    steps: [
      'Elige tus imágenes AVIF o suéltalas en la página. También puedes añadir otras imágenes y PDF.',
      'Arrastra las páginas para ordenarlas y recorta o gira cualquiera de ellas.',
      'Elige Export para guardar un solo PDF.',
    ],
    notes: [
      'Tu navegador lee el AVIF, así que usa uno actual: Chrome, Edge, Firefox o Safari 16.4 o posterior.',
      'Un PDF no puede contener AVIF, así que cada imagen se convierte una vez, en alta calidad.',
      'Las zonas transparentes salen blancas, como el papel.',
    ],
    questions: [
      {
        question: 'Mi AVIF no se abre. ¿Por qué?',
        answer:
          'Collated usa tu navegador para leer AVIF, y los navegadores antiguos no pueden. Actualiza tu navegador o prueba otro; en cualquier caso, el archivo nunca sale de tu dispositivo.',
      },
      {
        question: '¿Puedo obtener JPG en lugar de un PDF?',
        answer: 'Sí. Export puede guardar cada página como JPG o PNG.',
      },
    ],
  },
  'gif-to-pdf': {
    summary: 'Convierte imágenes GIF y BMP en un PDF.',
    heading: 'GIF y BMP a PDF',
    title: 'GIF a PDF y BMP a PDF: convierte imágenes en un solo PDF',
    description:
      'Convierte imágenes GIF y BMP en un solo PDF en tu navegador. Ordénalas y guárdalo. Los GIF animados dan su primer fotograma. Sin subir nada, gratis.',
    lead: 'Las imágenes antiguas, los cliparts y los dibujos suelen ser GIF o BMP. Conviértelos en un solo PDF, en el orden que quieras, sin subirlos a ningún sitio.',
    action: 'Elegir imágenes',
    drop: 'Suelta aquí tus imágenes GIF o BMP',
    steps: [
      'Elige tus imágenes GIF o BMP o suéltalas en la página. También puedes añadir otras imágenes y PDF.',
      'Arrastra las páginas para ordenarlas y recorta o gira cualquiera de ellas.',
      'Elige Export para guardar un solo PDF.',
    ],
    notes: [
      'Un GIF animado da su primer fotograma, como una página.',
      'Un PDF no puede contener GIF ni BMP, así que cada imagen se convierte una vez.',
      'Cada imagen se amplía para llenar la página. Para las pequeñas, elige Match image en Page setup.',
    ],
    questions: [
      {
        question: '¿Qué pasa con un GIF animado?',
        answer:
          'Su primer fotograma se convierte en la página. Una página de PDF no se mueve, así que el resto de la animación no se conserva.',
      },
      {
        question: '¿Se verá borrosa una imagen pequeña?',
        answer:
          'Una imagen diminuta estirada sobre toda una página puede verse así. Con Match image en Page setup, cada página tiene el tamaño de su imagen a la resolución que elijas.',
      },
    ],
  },
}

/** The All tools groups (#203), named in Spanish for the Spanish home page. */
export const TOOL_GROUPS_ES: Readonly<Record<ToolGroup, string>> = {
  convert: 'Convertir',
  organise: 'Organizar páginas',
  scan: 'Escanear',
  sign: 'Firmar y rellenar',
  protect: 'Proteger y compartir con seguridad',
  print: 'Imprimir y archivar',
}
