---
public: true
order: 91
---

# Aviso de privacidad

_Última actualización: 10 de diciembre de 2026._

_Esta es una traducción del [aviso de privacidad en inglés](../privacy.md). Si las dos versiones difieren, vale la versión en inglés._

Collated es una herramienta gratuita y de código abierto. Está hecha para que tus documentos nunca salgan de tu dispositivo, y este aviso explica exactamente qué significa eso.

## Qué contamos y por qué

Contamos las visitas y qué funciones de Collated se usan, para saber si la gente lo usa y en qué funciones trabajar después. Es todo lo que queremos saber, y nada de ello toca tus archivos.

- **Lo que se cuenta:** con peepless, totales diarios de páginas vistas y visitas: el tipo de página, el tipo de sitio del que llega una visita (como un buscador), el país y qué funciones se usan, como guardar un PDF o tachar algo. Vercel Web Analytics también registra cada página vista con la página, el sitio de procedencia, el tipo de navegador y de dispositivo, y la ciudad, sin cookies.
- **Lo que nunca se cuenta ni se envía:** tus archivos, sus nombres, las palabras que contienen, tu título, tus ajustes o cualquier cosa que escribas.
- **Cómo:** Vercel Web Analytics y peepless, un contador de código abierto. Los detalles están en [Lo que ve el alojamiento](#lo-que-ve-el-alojamiento), y [Check it yourself](../guide/check-it-yourself.md) (en inglés) explica cómo ver cada solicitud en tu propio navegador. En Collated, **What this page has sent** (en el menú **More**) las cuenta mientras trabajas.

## Tus documentos

Los archivos que añades, las páginas que ordenas y los PDF que exportas se procesan solo en tu navegador. Nunca se suben, y nadie, ni siquiera el autor, puede verlos. Mientras la página está abierta se guardan en su memoria, incluidas las páginas que quitaste, para que Undo pueda recuperarlas. Para que una recarga o una pestaña cerrada no te hagan perder el trabajo, también se guarda una copia en tu dispositivo (ver más abajo) hasta que empieces de nuevo, la descartes o desactives esa opción. **Start over** (en el menú **More** de la barra de herramientas) lo borra todo, incluida la copia de tu dispositivo, al instante. Un PDF que guardaste se queda donde lo guardaste.

## La cámara

**Take photo** pasa a la app de cámara de tu teléfono, así que Collated nunca tiene acceso a la cámara para ello. **Scan pages** pide la cámara a tu navegador, y solo cuando lo eliges. Mientras el escáner está abierto, Collated mira la imagen varias veces por segundo para encontrar los bordes de la página, en tu navegador; las páginas que capturas pasan a formar parte de tu documento como cualquier otro archivo. Nada de la cámara se sube, se graba ni se guarda aparte de esas páginas. La cámara se detiene cuando cierras el escáner o sales de la página. Si **Auto** está activado se recuerda como `collated:scan-auto`. Puedes retirar el acceso a la cámara en los ajustes del sitio de tu navegador en cualquier momento.

## Qué se guarda en tu dispositivo

- **Tus ajustes** (configuración de página, ppp de imagen para Match image, calidad de exportación y límite de tamaño, la opción de texto buscable y su idioma, las opciones de números de página, marcadores de archivo y PDF/A, y el aspecto de la marca de agua) se guardan en el almacenamiento local de tu navegador como `collated:settings`, para que estén ahí la próxima vez. Tu título, autor, asunto y palabras clave, tu encabezado, pie de página y números Bates, el texto de tu marca de agua y tu contraseña nunca se guardan ahí.
- **Tu documento actual,** para que puedas seguir donde lo dejaste tras una recarga o una pestaña cerrada: los archivos que añadiste (cada uno una vez), sus pequeñas vistas previas, el orden de las páginas y los ajustes, los nombres de las secciones, el título, el autor, el asunto y las palabras clave, y el historial de deshacer. Un PDF que abriste con su contraseña se guarda como copia desbloqueada, para que al restaurarlo no vuelva a pedirla; la contraseña en sí nunca se guarda. Se guarda en el IndexedDB de tu navegador (una base de datos llamada `collated-work`), solo en este dispositivo, y la próxima vez que abras Collated te pregunta **Restore your last document?** La contraseña nunca se guarda. **Discard** en esa pregunta, **Start over** o desactivar **Keep work after a reload** (en el menú **More**) lo borra al instante; con esa opción desactivada (se recuerda como `collated:keep-work`) no se guarda nada de tu documento. Si un documento es demasiado grande para el espacio que permite tu navegador, Collated te lo dice y no guarda nada de él.
- **Tu elección de tema claro u oscuro** (`mb-theme`).
- **Si esta visita ya se contó como persona** (`peepless:human:collated`), en el almacenamiento de sesión de la pestaña, que tu navegador borra al cerrarla.
- **Cuándo pidió apoyo Collated por última vez** (`collated:support-prompt`): la fecha en que mostró por última vez la nota tras una exportación, u `off` cuando eliges **Don’t ask again** o sigues uno de sus enlaces. Nada de la exportación en sí.
- **Las firmas que guardas,** solo si marcas **Save on this device for next time** al crear una (empieza sin marcar): la imagen de la firma (una pequeña imagen transparente) y cuándo la guardaste, en el IndexedDB de tu navegador (una base de datos llamada `collated-signatures`), solo en este dispositivo y nunca se suben. Se guardan las 12 más recientes. Borra una en **Saved** cuando firmes una página; borrar los datos de este sitio en tu navegador las borra todas. **Start over** y **Keep work after a reload** no las tocan, porque no forman parte de un documento. Una firma, un sello o una imagen que pones en una página forma parte de ese documento y se guarda con él como se describe arriba; una imagen se guarda solo como sus píxeles, sin el nombre ni los datos del archivo.
- **Collated en sí,** para que se abra y funcione sin conexión: su código, sus fuentes y sus páginas de ayuda y, una vez que los hayas usado, los decodificadores de HEIC y TIFF y el motor de reconocimiento de texto se guardan en el Cache Storage de tu navegador. No contienen nada de tus documentos. Los archivos que compartes con Collated desde otra app, o que eliges o sueltas en una de sus páginas de herramientas (como JPG a PDF), también esperan ahí el momento que tarda la app en abrirse, y luego se borran. Si la app nunca se abre (cierras la pestaña antes), los archivos de una página de herramientas se borran la próxima vez que se abra, cuando tengan diez minutos.
- **Datos de reconocimiento de texto:** si usas texto buscable o guardas como texto (TXT), los datos de reconocimiento de cada idioma que has usado (de 1 a 8 MB descomprimidos) se guardan en el IndexedDB de tu navegador para no volver a descargarlos; lo mismo los datos de orientación (unos 11 MB descomprimidos) si usas **Auto-rotate pages**. Ninguno contiene nada de tus documentos.

Puedes borrar todo esto en los ajustes del sitio de tu navegador. No hay cookies.

## Lo que ve el alojamiento

Collated es un conjunto de archivos estáticos servidos por Vercel, en collatedpdf.com. Como cualquier sitio web, el alojamiento recibe la información estándar de cada solicitud cuando tu navegador descarga esos archivos: tu dirección IP, el agente de usuario de tu navegador, la hora y qué archivo se pidió (por ejemplo, los datos de reconocimiento de texto la primera vez que usas texto buscable o guardas como texto). Se usa para hacer funcionar el servicio y protegerlo, no para seguirte.

Collated cuenta las páginas vistas con [Vercel Web Analytics](https://vercel.com/docs/analytics/privacy-policy), para saber cuánta gente lo usa. No pone cookies ni guarda nada en tu navegador; Vercel registra la hora, la página (sin nada identificativo en la cadena de consulta), el sitio de procedencia, tu país, región y ciudad, tu navegador y sistema operativo con sus versiones, y tu tipo de dispositivo, y reconoce una visita repetida dentro del mismo día solo mediante un hash que descarta. Nunca ve tus imágenes, tus documentos ni nada de lo que escribes. Consulta la [política de privacidad de Vercel](https://vercel.com/legal/privacy-policy).

Collated también lleva totales diarios de visitas y de unas pocas acciones hechas en él, en mattblack.space, el sitio del creador de Collated, mediante [peepless](https://github.com/mtblck/peepless), un contador de código abierto. La página envía cada recuento a su propio sitio, que lo reenvía; allí se suma al total de ese día y no se guarda nada más:

- **Páginas vistas,** con el tipo de página (la app, la página de todas las herramientas, una página de herramienta como JPG a PDF, la guía, las páginas en español, o este aviso y los términos), nunca su dirección.
- **Visitas:** cuando llegas desde otro sitio, el nombre de ese sitio (por ejemplo google.com), que se convierte en un tipo de lugar (un buscador, LinkedIn, otro sitio) y luego se olvida, y tu país, a partir de la cabecera que Vercel añade a cada solicitud (nunca a partir de tu dirección IP). Una visita cuenta como persona en cuanto tocas, haces clic, pulsas una tecla o giras la rueda del ratón, o tras 10 segundos con la página en pantalla; para contarlo una sola vez en las páginas de una misma visita, esta pestaña lo recuerda (ver arriba).
- **Lo que se hizo,** solo como un nombre: páginas añadidas (una vez por visita, y si fue con la cámara de escaneo o enviadas desde otra app), un PDF guardado, páginas guardadas o compartidas como imágenes, y si el archivo guardado tenía texto buscable, era un cuadernillo o un póster, estaba firmado o rellenado, o tenía algo tachado; y seguir un enlace a Ko-fi.

Nada de ello contiene información sobre ti, tus archivos, sus nombres, tu título o tus ajustes. Los navegadores automatizados no envían nada.

## Enlaces externos

**Support Collated** lleva a Ko-fi, **GitHub Sponsors** a GitHub Sponsors y **Source code** a GitHub. Esos sitios tienen sus propias políticas de privacidad y solo te ven si sigues el enlace. El botón **Support** en la esquina de la página de inicio forma parte de Collated y no carga nada de Ko-fi; si lo sigues, Ko-fi sabe que llegaste desde collatedpdf.com, pero no desde qué página.

## Contacto

Preguntas sobre privacidad: [abre un issue en GitHub](https://github.com/mtblck/collated/issues). Collated lo hace Matt Black.
