// What's new: the release notes users see once after an update. They ship
// with the extension (never fetched: nothing leaves the browser). Add an
// entry, newest first, when bumping manifest.base.json's version: a user
// sees every entry newer than the version they last saw, so a skipped
// update's notes still show. For a message without an update, Shelf's
// release.json `notice` (a banner on every page, shelf.PhiTeX.org/release.py).
//
// Each title and item says itself in every language it has been written in:
// `en` always (the source), the others as their translations come (ar, es,
// hi, zh-CN: the interface's languages, phitex/viewer/src/i18n). A language
// not there yet shows the English: a release's notes ship before their
// translations are reviewed.

import { lang, type Lang } from "./common/viewer/i18n/index.ts";

/** A note's text: English, with the languages it has been translated into (a bare string: English alone). */
export type Text = string | ({ en: string } & Partial<Record<Lang, string>>);

/** `t` in the language `l` (the interface's), else its English. */
export function said(t: Text, l: Lang = lang()): string {
  return typeof t === "string" ? t : (t[l] ?? t.en);
}

export interface News {
  version: string;
  date: string;
  title: Text;
  items: Text[];
  /** GitHub logins of the people whose reports shaped this release: thanked under its notes, their names aglow. */
  thanks?: string[];
  /** GitHub logins of the people whose pull requests were merged in this release: thanked after the reporters, in the same glow. */
  pulls?: string[];
  /** A button beside "Got it" (e.g. a donation page), opened in a new tab. */
  link?: { label: string; href: string };
}

/** A "Support PhiTeX" button on every What's new (null: none), e.g. { label: "♥ Support PhiTeX", href: "https://…" }. */
export const SUPPORT: { label: string; href: string } | null = null;

export const NEWS: News[] = [
  {
    version: "1.0.5",
    date: "2026-12-06",
    title: {
      en: "± Changes",
      ar: "± التغييرات",
      es: "± Cambios",
      hi: "± बदलाव",
      "zh-CN": "± 更改",
    },
    items: [
      {
        en: "Compare and Blame are now one button, ± Changes. Close its popover and the diff or Blame's colours stay on the pages until you stop them. Pick any two versions, step through the changes with ] and [, and choose how they look.",
        ar: "أصبحت المقارنة والتأليف زرًا واحدًا: ± التغييرات. أغلق نافذته المنبثقة وتبقى الفروق أو ألوان التأليف على الصفحات حتى توقفها. اختر أي نسختين، وتنقّل بين التغييرات بـ ] و[، واختر مظهرها.",
        es: "Comparar y Autoría son ahora un solo botón, ± Cambios. Cierra su ventana y las diferencias o los colores de Autoría siguen en las páginas hasta que los detengas. Elige dos versiones cualesquiera, recorre los cambios con ] y [, y decide cómo se ven.",
        hi: "तुलना और लेखक अब एक ही बटन हैं, ± बदलाव। इसका पॉपओवर बंद करने पर भी अंतर या लेखक के रंग पेजों पर तब तक रहते हैं जब तक आप उन्हें रोकें नहीं। कोई भी दो संस्करण चुनें, ] और [ से बदलावों में आगे-पीछे जाएँ, और चुनें कि वे कैसे दिखें।",
        "zh-CN": "比较和溯源现在合为一个按钮：± 更改。关闭它的弹出框后，差异或溯源颜色仍会留在页面上，直到你停止。可以选任意两个版本，用 ] 和 [ 逐处浏览更改，并选择它们的外观。",
      },
      {
        en: "Blame shows who typed every character, read straight from the project's history.",
        ar: "يُظهر التأليف من كتب كل محرف، مقروءًا مباشرة من سجل المشروع.",
        es: "Autoría muestra quién escribió cada carácter, leído directamente del historial del proyecto.",
        hi: "लेखक दिखाता है कि हर अक्षर किसने टाइप किया, सीधे प्रोजेक्ट के इतिहास से पढ़कर।",
        "zh-CN": "溯源会显示每个字符是谁输入的，直接从项目历史中读取。",
      },
      {
        en: "Projects open faster: PhiTeX reads your files one by one and keeps them in your browser, so reopening a project fetches only what changed.",
        ar: "تُفتح المشاريع أسرع: يقرأ PhiTeX ملفاتك واحدًا تلو الآخر ويحفظها في متصفحك، فلا تجلب إعادة فتح المشروع إلا ما تغيّر.",
        es: "Los proyectos se abren más rápido: PhiTeX lee tus archivos uno a uno y los guarda en tu navegador, así que al volver a abrir un proyecto solo descarga lo que cambió.",
        hi: "प्रोजेक्ट तेज़ी से खुलते हैं: PhiTeX आपकी फ़ाइलें एक-एक करके पढ़ता है और आपके ब्राउज़र में रखता है, इसलिए प्रोजेक्ट दोबारा खोलने पर सिर्फ़ बदला हुआ हिस्सा लाया जाता है।",
        "zh-CN": "项目打开得更快：PhiTeX 逐个读取你的文件并保存在浏览器中，因此重新打开项目时只获取变化的部分。",
      },
      {
        en: "Double-click works while the first build is still running.",
        ar: "النقر المزدوج يعمل أثناء استمرار البناء الأول.",
        es: "El doble clic funciona mientras la primera generación sigue en marcha.",
        hi: "पहला बिल्ड चलते हुए भी डबल-क्लिक काम करता है।",
        "zh-CN": "首次构建仍在运行时，双击也能用。",
      },
      {
        en: "Page colours in Settings: Sepia, Dark, High contrast or your own.",
        ar: "ألوان الصفحة في الإعدادات: بني داكن، أو داكن، أو تباين عالٍ، أو ألوانك الخاصة.",
        es: "Colores de página en Ajustes: sepia, oscuro, alto contraste o los tuyos.",
        hi: "सेटिंग्स में पेज के रंग: सीपिया, डार्क, उच्च कंट्रास्ट या आपके अपने।",
        "zh-CN": "设置中的页面颜色：棕褐、深色、高对比度或你自己的颜色。",
      },
      {
        en: "Download PDF names the file after your document's title, or the project's name.",
        ar: "يسمّي «تنزيل PDF» الملف بعنوان مستندك، أو باسم المشروع.",
        es: "Descargar PDF pone al archivo el título de tu documento o el nombre del proyecto.",
        hi: "PDF डाउनलोड करें फ़ाइल का नाम आपके दस्तावेज़ के शीर्षक या प्रोजेक्ट के नाम पर रखता है।",
        "zh-CN": "“下载 PDF”会以文档标题或项目名称命名文件。",
      },
      {
        en: "Fixed: switching files no longer rebuilds the document, and Compare builds pages where removed text used colours, counters or equations.",
        ar: "أُصلح: لم يعد التبديل بين الملفات يعيد بناء المستند، وتبني المقارنة الصفحات التي استخدم فيها النص المحذوف ألوانًا أو عدّادات أو معادلات.",
        es: "Corregido: cambiar de archivo ya no vuelve a generar el documento, y Comparar genera las páginas donde el texto eliminado usaba colores, contadores o ecuaciones.",
        hi: "ठीक किया: फ़ाइलें बदलने पर अब दस्तावेज़ फिर से बिल्ड नहीं होता, और तुलना उन पेजों को भी बनाती है जहाँ हटाए गए टेक्स्ट में रंग, काउंटर या समीकरण थे।",
        "zh-CN": "已修复：切换文件不再重新构建文档；比较会构建被删除文字使用了颜色、计数器或公式的页面。",
      },
    ],
    thanks: ["vancleve", "mocenigo", "mateoinc", "niv-l", "yzr278892", "Sam-Fic"],
    pulls: ["faris0x"],
  },
  {
    version: "1.0.4",
    date: "2026-11-17",
    title: {
      en: "Compare, rethought",
      ar: "المقارنة، بتصميم جديد",
      es: "Comparar, repensado",
      hi: "तुलना, नए सिरे से",
      "zh-CN": "比较，重新设计",
    },
    items: [
      {
        en: "Compare follows your document's structure. Figures, tables, pictures and equations are compared as whole pieces or row by row, a replaced image appears next to the old one, and citations show only the references that changed.",
        ar: "تتبع المقارنة بنية مستندك. تُقارن الأشكال والجداول والرسوم والمعادلات قطعًا كاملة أو صفًا صفًا، وتظهر الصورة المستبدلة بجانب القديمة، ولا تعرض الاستشهادات إلا المراجع التي تغيّرت.",
        es: "Comparar sigue la estructura de tu documento. Las figuras, tablas, dibujos y ecuaciones se comparan como piezas completas o fila a fila, una imagen sustituida aparece junto a la anterior, y las citas muestran solo las referencias que cambiaron.",
        hi: "तुलना आपके दस्तावेज़ की संरचना के हिसाब से चलती है। चित्र, तालिकाएँ, ड्रॉइंग और समीकरण पूरे टुकड़ों में या पंक्ति-दर-पंक्ति तुलना होते हैं, बदला गया चित्र पुराने के बगल में दिखता है, और उद्धरणों में सिर्फ़ बदले हुए संदर्भ दिखते हैं।",
        "zh-CN": "比较会遵循文档的结构。图片、表格、绘图和公式会整体或逐行比较，被替换的图片会显示在旧图旁边，文献引用只显示有变化的条目。",
      },
      {
        en: "Blame, next to Compare, shows who last changed each line right on the pages, coloured by author or age, or since a version you pick.",
        ar: "يعرض التأليف، بجانب المقارنة، من غيّر كل سطر آخر مرة على الصفحات مباشرة، ملوّنًا بحسب المؤلف أو العمر، أو منذ نسخة تختارها.",
        es: "Autoría, junto a Comparar, muestra en las propias páginas quién cambió cada línea por última vez, coloreado por autor o antigüedad, o desde una versión que elijas.",
        hi: "तुलना के बगल में लेखक, सीधे पेजों पर दिखाता है कि हर पंक्ति आख़िरी बार किसने बदली, लेखक या उम्र के अनुसार रंगकर, या आपके चुने संस्करण के बाद से।",
        "zh-CN": "比较旁边的溯源会直接在页面上显示每一行最后是谁改的，可按作者或时间着色，或从你选择的版本起算。",
      },
      {
        en: "Fixed: projects open in Firefox again.",
        ar: "أُصلح: تُفتح المشاريع في Firefox مجددًا.",
        es: "Corregido: los proyectos vuelven a abrirse en Firefox.",
        hi: "ठीक किया: प्रोजेक्ट फिर से Firefox में खुलते हैं।",
        "zh-CN": "已修复：项目又能在 Firefox 中打开了。",
      },
    ],
  },
  {
    version: "1.0.3",
    date: "2026-11-17",
    title: {
      en: "Reopening in an instant",
      ar: "إعادة الفتح في لحظة",
      es: "Reabrir en un instante",
      hi: "पल भर में दोबारा खोलें",
      "zh-CN": "瞬间重新打开",
    },
    items: [
      {
        en: "Reopening a project is fast. ⚡ Instant keeps what it built and continues from there, often in well under a second instead of several.",
        ar: "إعادة فتح مشروع سريعة. يحتفظ ⚡ Instant بما بناه ويكمل من هناك، غالبًا في أقل من ثانية بكثير بدلًا من عدة ثوانٍ.",
        es: "Reabrir un proyecto es rápido. ⚡ Instant guarda lo que generó y continúa desde ahí, a menudo en mucho menos de un segundo en lugar de varios.",
        hi: "प्रोजेक्ट दोबारा खोलना तेज़ है। ⚡ Instant जो बना चुका है उसे रखता है और वहीं से आगे बढ़ता है, अक्सर कई सेकंड की जगह एक सेकंड से भी काफ़ी कम में।",
        "zh-CN": "重新打开项目很快。⚡ Instant 会保留已构建的内容并从那里继续，通常远不到一秒，而不是好几秒。",
      },
      {
        en: "Your recent projects appear first in the folder view, along with the folder each one is in.",
        ar: "تظهر مشاريعك الأخيرة أولًا في عرض المجلدات، مع المجلد الذي يوجد فيه كل منها.",
        es: "Tus proyectos recientes aparecen primero en la vista de carpetas, junto con la carpeta en la que está cada uno.",
        hi: "आपके हाल के प्रोजेक्ट फ़ोल्डर व्यू में सबसे पहले दिखते हैं, साथ में यह भी कि हर एक किस फ़ोल्डर में है।",
        "zh-CN": "你最近的项目会最先显示在文件夹视图中，并附上各自所在的文件夹。",
      },
      {
        en: "Fixed: Compare works in Firefox again.",
        ar: "أُصلح: تعمل المقارنة في Firefox مجددًا.",
        es: "Corregido: Comparar vuelve a funcionar en Firefox.",
        hi: "ठीक किया: तुलना फिर से Firefox में काम करती है।",
        "zh-CN": "已修复：比较又能在 Firefox 中使用了。",
      },
      {
        en: "Citation cards link to the DOI, so you can click it to open the paper.",
        ar: "ترتبط بطاقات الاستشهاد بالمعرّف DOI، فيمكنك النقر لفتح الورقة.",
        es: "Las tarjetas de citas enlazan al DOI, así que puedes hacer clic para abrir el artículo.",
        hi: "उद्धरण कार्ड DOI से लिंक होते हैं, ताकि आप क्लिक करके पेपर खोल सकें।",
        "zh-CN": "文献引用卡片链接到 DOI，点击即可打开论文。",
      },
      {
        en: "The contents panel shows the page numbers your document prints, like iv or A-3.",
        ar: "تعرض لوحة المحتويات أرقام الصفحات كما يطبعها مستندك، مثل iv أو A-3.",
        es: "El panel del índice muestra los números de página que imprime tu documento, como iv o A-3.",
        hi: "विषय-सूची पैनल वही पेज नंबर दिखाता है जो आपका दस्तावेज़ छापता है, जैसे iv या A-3।",
        "zh-CN": "目录面板显示文档实际印出的页码，如 iv 或 A-3。",
      },
      {
        en: "Fixed: double-click and selection land on the right text in floats on later pages.",
        ar: "أُصلح: يصيب النقر المزدوج والتحديد النص الصحيح في العناصر العائمة في الصفحات اللاحقة.",
        es: "Corregido: el doble clic y la selección caen en el texto correcto de los flotantes de páginas posteriores.",
        hi: "ठीक किया: बाद के पेजों के फ़्लोट में डबल-क्लिक और चयन सही टेक्स्ट पर पड़ते हैं।",
        "zh-CN": "已修复：在后续页面的浮动体中，双击和选择会落在正确的文字上。",
      },
      {
        en: "If ⚡ Instant can't start, it tells you where it stopped and why instead of waiting on “Reading the project”, and Copy debug info still works.",
        ar: "إذا تعذّر بدء ⚡ Instant، فإنه يخبرك أين توقف ولماذا بدلًا من الانتظار عند «جارٍ قراءة المشروع»، ويبقى «نسخ معلومات التصحيح» يعمل.",
        es: "Si ⚡ Instant no puede iniciarse, te dice dónde se detuvo y por qué en lugar de quedarse en «Leyendo el proyecto», y Copiar información de depuración sigue funcionando.",
        hi: "अगर ⚡ Instant शुरू नहीं हो पाता, तो “प्रोजेक्ट पढ़ा जा रहा है” पर अटकने की बजाय बताता है कि वह कहाँ और क्यों रुका, और डिबग जानकारी कॉपी करें फिर भी काम करता है।",
        "zh-CN": "如果 ⚡ Instant 无法启动，它会告诉你停在哪里以及原因，而不是一直停在“正在读取项目”，并且“复制调试信息”仍然可用。",
      },
    ],
  },
  {
    version: "1.0.2",
    date: "2026-11-15",
    title: {
      en: "Zoom and Colour lines",
      ar: "التكبير والأسطر الملوّنة",
      es: "Zoom y Líneas de color",
      hi: "ज़ूम और रंगीन पंक्तियाँ",
      "zh-CN": "缩放和彩色行",
    },
    items: [
      {
        en: "Zoom into a link preview with Ctrl+scroll, a pinch or its magnifier buttons. A pinned preview keeps its zoom, and you can drag to look around.",
        ar: "كبّر معاينة الرابط باستخدام التمرير مع Ctrl أو بالقرص أو بأزرار العدسة. تحتفظ المعاينة المثبّتة بتكبيرها، ويمكنك السحب للتنقل فيها.",
        es: "Acerca la vista previa de un enlace con Ctrl+rueda, pellizcando o con sus botones de lupa. Una vista previa fijada conserva su zoom y puedes arrastrar para moverte.",
        hi: "Ctrl+स्क्रॉल, पिंच या उसके मैग्निफ़ायर बटनों से लिंक प्रीव्यू में ज़ूम करें। पिन किया प्रीव्यू अपना ज़ूम रखता है, और आप खींचकर चारों ओर देख सकते हैं।",
        "zh-CN": "用 Ctrl+滚轮、双指缩放或放大镜按钮放大链接预览。固定的预览会保持缩放，你可以拖动查看。",
      },
      {
        en: "Colour lines: a reading aid that shades each line in its own colour so your eyes don't lose their place. It has its own Settings tab and handles two-column layouts.",
        ar: "الأسطر الملوّنة: مساعدة على القراءة تظلّل كل سطر بلونه الخاص كي لا تفقد عيناك موضعهما. لها تبويبها الخاص في الإعدادات وتتعامل مع تخطيطات العمودين.",
        es: "Líneas de color: una ayuda de lectura que tiñe cada línea con su propio color para que tus ojos no pierdan el sitio. Tiene su propia pestaña en Ajustes y funciona con diseños a dos columnas.",
        hi: "रंगीन पंक्तियाँ: पढ़ने में एक मदद जो हर पंक्ति को उसके अपने रंग में रंगती है ताकि आपकी आँखें जगह न खोएँ। सेटिंग्स में इसका अपना टैब है और यह दो-कॉलम लेआउट भी संभालती है।",
        "zh-CN": "彩色行：一种阅读辅助，为每一行着上自己的颜色，让你的视线不会跟丢。它在设置中有自己的标签页，也支持双栏版面。",
      },
      {
        en: "Holding j or k scrolls smoothly, and J and K zoom smoothly like the mouse wheel.",
        ar: "الضغط المستمر على j أو k يمرّر بسلاسة، وJ وK يكبّران بسلاسة مثل عجلة الفأرة.",
        es: "Mantener pulsada j o k desplaza con suavidad, y J y K hacen zoom con suavidad, como la rueda del ratón.",
        hi: "j या k दबाए रखने से आसानी से स्क्रॉल होता है, और J और K माउस व्हील की तरह आसानी से ज़ूम करते हैं।",
        "zh-CN": "按住 j 或 k 可平滑滚动，J 和 K 可像鼠标滚轮一样平滑缩放。",
      },
      {
        en: "Bug fixes.",
        ar: "إصلاحات للأخطاء.",
        es: "Correcciones de errores.",
        hi: "बग सुधार।",
        "zh-CN": "错误修复。",
      },
    ],
  },
  {
    version: "1.0.1",
    date: "2026-11-12",
    title: {
      en: "Fixes",
      ar: "إصلاحات",
      es: "Correcciones",
      hi: "सुधार",
      "zh-CN": "修复",
    },
    items: [
      {
        en: "Fixed: a citation's card shows the work it cites, not the entry before it.",
        ar: "أُصلح: تعرض بطاقة الاستشهاد العمل الذي يستشهد به، لا المدخل الذي قبله.",
        es: "Corregido: la tarjeta de una cita muestra la obra que cita, no la entrada anterior.",
        hi: "ठीक किया: उद्धरण का कार्ड वही रचना दिखाता है जिसका वह उद्धरण देता है, उससे पहले वाली प्रविष्टि नहीं।",
        "zh-CN": "已修复：文献引用卡片显示它引用的文献，而不是前一条。",
      },
      {
        en: "Fixed: after a keystroke, the status shows how long that page took (“Built · 35 ms”), not an older, longer wait.",
        ar: "أُصلح: بعد ضغطة مفتاح، تعرض الحالة كم استغرقت تلك الصفحة («تم البناء · 35 ms»)، لا انتظارًا أقدم وأطول.",
        es: "Corregido: tras una pulsación, el estado muestra cuánto tardó esa página («Generado · 35 ms»), no una espera anterior y más larga.",
        hi: "ठीक किया: किसी कीस्ट्रोक के बाद, स्टेटस बताता है कि उस पेज में कितना समय लगा (“बिल्ड हो गया · 35 ms”), कोई पुराना, लंबा इंतज़ार नहीं।",
        "zh-CN": "已修复：按键后，状态显示那一页的耗时（“已构建 · 35 ms”），而不是更早、更长的等待。",
      },
      {
        en: "Fixed: Bad Apple plays from its first frame, and a newly picked loading animation plays the next time you open a document.",
        ar: "أُصلح: يُعرض Bad Apple من إطاره الأول، ويُعرض الرسم المتحرك للتحميل المختار حديثًا في المرة التالية التي تفتح فيها مستندًا.",
        es: "Corregido: Bad Apple se reproduce desde su primer fotograma, y una animación de carga recién elegida se reproduce la próxima vez que abras un documento.",
        hi: "ठीक किया: Bad Apple अपने पहले फ़्रेम से चलता है, और नया चुना लोडिंग एनिमेशन अगली बार दस्तावेज़ खोलने पर चलता है।",
        "zh-CN": "已修复：Bad Apple 从第一帧开始播放；新选的加载动画会在你下次打开文档时播放。",
      },
    ],
  },
  {
    version: "1.0.0",
    date: "2026-11-08",
    title: {
      en: "PhiTeX 1.0",
      ar: "PhiTeX 1.0",
      es: "PhiTeX 1.0",
      hi: "PhiTeX 1.0",
      "zh-CN": "PhiTeX 1.0",
    },
    items: [
      {
        en: "The engine's first stable release. For a pdfLaTeX document, its PDF is byte for byte what pdfTeX makes, from the first build and after every edit.",
        ar: "أول إصدار مستقر للمحرك. لمستند pdfLaTeX، يطابق ملف PDF الذي ينتجه ما يصنعه pdfTeX بايتًا ببايت، من البناء الأول وبعد كل تعديل.",
        es: "La primera versión estable del motor. Para un documento de pdfLaTeX, su PDF es byte a byte el que produce pdfTeX, desde la primera generación y tras cada edición.",
        hi: "इंजन की पहली स्थिर रिलीज़। pdfLaTeX दस्तावेज़ के लिए, इसका PDF बाइट-दर-बाइट वही है जो pdfTeX बनाता है, पहले बिल्ड से और हर संपादन के बाद।",
        "zh-CN": "引擎的第一个稳定版本。对于 pdfLaTeX 文档，它的 PDF 与 pdfTeX 生成的逐字节一致，从首次构建到每次编辑之后都是如此。",
      },
      {
        en: "Firefox: the extension runs there too.",
        ar: "Firefox: تعمل الإضافة هناك أيضًا.",
        es: "Firefox: la extensión también funciona allí.",
        hi: "Firefox: एक्सटेंशन वहाँ भी चलता है।",
        "zh-CN": "Firefox：扩展也能在那里运行。",
      },
      {
        en: "Code listings with <code>minted</code> work: Pygments runs in your browser.",
        ar: "تعمل قوائم الشيفرة باستخدام <code>minted</code>: يعمل Pygments في متصفحك.",
        es: "Los listados de código con <code>minted</code> funcionan: Pygments se ejecuta en tu navegador.",
        hi: "<code>minted</code> वाली कोड लिस्टिंग काम करती हैं: Pygments आपके ब्राउज़र में चलता है।",
        "zh-CN": "使用 <code>minted</code> 的代码清单可以工作：Pygments 在你的浏览器中运行。",
      },
      {
        en: "Typing is faster: a keystroke's page comes sooner, most of all in long documents.",
        ar: "الكتابة أسرع: تصل صفحة ضغطة المفتاح أسرع، خاصةً في المستندات الطويلة.",
        es: "Escribir es más rápido: la página de cada pulsación llega antes, sobre todo en documentos largos.",
        hi: "टाइपिंग तेज़ है: कीस्ट्रोक का पेज जल्दी आता है, ख़ासकर लंबे दस्तावेज़ों में।",
        "zh-CN": "输入更快了：按键对应的页面来得更早，长文档尤其明显。",
      },
      {
        en: "A <code>latexmkrc</code> at the project's root is read: the folders its <code>TEXINPUTS</code> adds are searched.",
        ar: "يُقرأ ملف <code>latexmkrc</code> في جذر المشروع: يُبحث في المجلدات التي يضيفها <code>TEXINPUTS</code> الخاص به.",
        es: "Se lee un <code>latexmkrc</code> en la raíz del proyecto: se buscan las carpetas que añade su <code>TEXINPUTS</code>.",
        hi: "प्रोजेक्ट की रूट में रखी <code>latexmkrc</code> पढ़ी जाती है: उसके <code>TEXINPUTS</code> में जोड़े गए फ़ोल्डर खोजे जाते हैं।",
        "zh-CN": "会读取项目根目录下的 <code>latexmkrc</code>：会搜索它的 <code>TEXINPUTS</code> 添加的文件夹。",
      },
      {
        en: "A project made or copied inside a folder on Overleaf's dashboard stays in that folder.",
        ar: "يبقى المشروع المُنشأ أو المنسوخ داخل مجلد في لوحة Overleaf في ذلك المجلد.",
        es: "Un proyecto creado o copiado dentro de una carpeta del panel de Overleaf se queda en esa carpeta.",
        hi: "Overleaf के डैशबोर्ड पर किसी फ़ोल्डर के अंदर बनाया या कॉपी किया गया प्रोजेक्ट उसी फ़ोल्डर में रहता है।",
        "zh-CN": "在 Overleaf 项目列表的文件夹中新建或复制的项目会留在该文件夹中。",
      },
      {
        en: "PNG and JPEG figures show on the ⚡ page.",
        ar: "تظهر أشكال PNG وJPEG على صفحة ⚡.",
        es: "Las figuras PNG y JPEG se ven en la página ⚡.",
        hi: "PNG और JPEG चित्र ⚡ पेज पर दिखते हैं।",
        "zh-CN": "PNG 和 JPEG 图片会显示在 ⚡ 页面上。",
      },
      {
        en: "A loading animation while the first page is typeset, a different one each time. Pick one, or none, in Settings › Appearance.",
        ar: "رسم متحرك للتحميل أثناء تنضيد الصفحة الأولى، مختلف في كل مرة. اختر واحدًا، أو لا شيء، من الإعدادات › المظهر.",
        es: "Una animación de carga mientras se compone la primera página, distinta cada vez. Elige una, o ninguna, en Ajustes › Apariencia.",
        hi: "पहला पेज टाइपसेट होते समय एक लोडिंग एनिमेशन, हर बार अलग। सेटिंग्स › रूप में कोई एक चुनें, या कोई नहीं।",
        "zh-CN": "排版第一页时播放加载动画，每次不同。可在 设置 › 外观 中选择一个，或不选。",
      },
    ],
  },
  {
    version: "0.7.0",
    date: "2026-10-30",
    title: {
      en: "A new package server, and a clean recompile",
      ar: "خادم حزم جديد، وإعادة ترجمة نظيفة",
      es: "Un nuevo servidor de paquetes, y una recompilación limpia",
      hi: "नया पैकेज सर्वर, और क्लीन रीकंपाइल",
      "zh-CN": "新的宏包服务器，以及完整重新编译",
    },
    items: [
      {
        en: "TeX Live packages now come from Shelf's new server (TeX Live 2026, release 7), and every package is checked against the release's list of fingerprints before it is used or kept.",
        ar: "تأتي حزم TeX Live الآن من خادم Shelf الجديد (TeX Live 2026، الإصدار 7)، وتُطابَق كل حزمة مع قائمة بصمات الإصدار قبل استخدامها أو حفظها.",
        es: "Los paquetes de TeX Live llegan ahora del nuevo servidor de Shelf (TeX Live 2026, versión 7), y cada paquete se comprueba con la lista de huellas de la versión antes de usarlo o guardarlo.",
        hi: "TeX Live पैकेज अब Shelf के नए सर्वर (TeX Live 2026, रिलीज़ 7) से आते हैं, और हर पैकेज को इस्तेमाल करने या रखने से पहले रिलीज़ की फ़िंगरप्रिंट सूची से जाँचा जाता है।",
        "zh-CN": "TeX Live 宏包现在来自 Shelf 的新服务器（TeX Live 2026，第 7 版），每个宏包在使用或保存前都会与该版本的指纹列表核对。",
      },
      {
        en: "⚡ Instant has its own clean recompile button beside Recompile; Overleaf's \"Recompile from scratch\" also starts ⚡ Instant from scratch.",
        ar: "لـ ⚡ Instant زر إعادة ترجمة نظيفة خاص به بجانب «إعادة الترجمة»؛ كما أن «إعادة الترجمة من الصفر» في Overleaf تبدأ ⚡ Instant من الصفر أيضًا.",
        es: "⚡ Instant tiene su propio botón de recompilación limpia junto a Recompilar; «Recompilar desde cero» de Overleaf también reinicia ⚡ Instant desde cero.",
        hi: "⚡ Instant का Recompile के बगल में अपना क्लीन रीकंपाइल बटन है; Overleaf का “Recompile from scratch” भी ⚡ Instant को शुरू से चलाता है।",
        "zh-CN": "⚡ Instant 在“重新编译”旁有了自己的完整重新编译按钮；Overleaf 的“从头重新编译”也会让 ⚡ Instant 从头开始。",
      },
      {
        en: "Restoring a file from Overleaf's history now updates the ⚡ preview; before, the old text could stay in it.",
        ar: "استعادة ملف من سجل Overleaf تحدّث الآن معاينة ⚡؛ في السابق، كان النص القديم قد يبقى فيها.",
        es: "Restaurar un archivo desde el historial de Overleaf ahora actualiza la vista previa ⚡; antes, el texto antiguo podía quedarse en ella.",
        hi: "Overleaf के इतिहास से कोई फ़ाइल लौटाने पर अब ⚡ प्रीव्यू अपडेट होता है; पहले पुराना टेक्स्ट उसमें रह सकता था।",
        "zh-CN": "从 Overleaf 历史中恢复文件现在会更新 ⚡ 预览；以前旧文字可能还留在其中。",
      },
      {
        en: "While you type, the preview marks the word you are in, no longer flickering to the whole line.",
        ar: "أثناء الكتابة، تميّز المعاينة الكلمة التي أنت فيها، دون أن تومض إلى السطر كله.",
        es: "Mientras escribes, la vista previa marca la palabra en la que estás, sin parpadear ya a la línea entera.",
        hi: "लिखते समय प्रीव्यू उस शब्द को चिह्नित करता है जिसमें आप हैं, अब पूरी पंक्ति पर नहीं टिमटिमाता।",
        "zh-CN": "输入时，预览会标出你所在的词，不再闪烁到整行。",
      },
    ],
  },
  {
    version: "0.5.2",
    date: "2026-10-08",
    title: {
      en: "A smaller download",
      ar: "تنزيل أصغر",
      es: "Una descarga más pequeña",
      hi: "छोटा डाउनलोड",
      "zh-CN": "更小的下载",
    },
    items: [
      {
        en: "The extension is about half the size: the TeX Live packages it used to include now download in the background after install, with the others most papers use.",
        ar: "حجم الإضافة نحو النصف: حزم TeX Live التي كانت تتضمنها تُنزَّل الآن في الخلفية بعد التثبيت، مع الحزم الأخرى التي تستخدمها معظم الأوراق.",
        es: "La extensión ocupa la mitad: los paquetes de TeX Live que solía incluir se descargan ahora en segundo plano tras instalarla, junto con los demás que usan la mayoría de los artículos.",
        hi: "एक्सटेंशन लगभग आधे आकार का है: पहले शामिल TeX Live पैकेज अब इंस्टॉल के बाद बैकग्राउंड में डाउनलोड होते हैं, साथ में वे बाकी पैकेज भी जो ज़्यादातर पेपर इस्तेमाल करते हैं।",
        "zh-CN": "扩展的大小约减半：以前内置的 TeX Live 宏包现在会在安装后于后台下载，连同大多数论文使用的其他宏包。",
      },
    ],
  },
  {
    version: "0.5.1",
    date: "2026-10-08",
    title: {
      en: "Edits in files inside folders show again",
      ar: "تعديلات الملفات داخل المجلدات تظهر مجددًا",
      es: "Las ediciones en archivos dentro de carpetas vuelven a verse",
      hi: "फ़ोल्डरों के अंदर की फ़ाइलों के संपादन फिर दिखते हैं",
      "zh-CN": "文件夹中文件的编辑又能显示了",
    },
    items: [
      {
        en: "Editing a file inside a folder (sections/intro.tex, …) updates the ⚡ preview again; before, the edit was built but the page never changed.",
        ar: "تحرير ملف داخل مجلد (sections/intro.tex، …) يحدّث معاينة ⚡ مجددًا؛ في السابق، كان التعديل يُبنى لكن الصفحة لا تتغيّر أبدًا.",
        es: "Editar un archivo dentro de una carpeta (sections/intro.tex, …) vuelve a actualizar la vista previa ⚡; antes, la edición se generaba pero la página nunca cambiaba.",
        hi: "किसी फ़ोल्डर के अंदर की फ़ाइल (sections/intro.tex, …) संपादित करने पर ⚡ प्रीव्यू फिर अपडेट होता है; पहले संपादन बिल्ड होता था पर पेज कभी नहीं बदलता था।",
        "zh-CN": "编辑文件夹中的文件（sections/intro.tex、…）会再次更新 ⚡ 预览；以前编辑会被构建，但页面从不变化。",
      },
      {
        en: "Clicking a folder in the file tree no longer stops the open file's edits from reaching the preview.",
        ar: "لم يعد النقر على مجلد في شجرة الملفات يمنع وصول تعديلات الملف المفتوح إلى المعاينة.",
        es: "Hacer clic en una carpeta del árbol de archivos ya no impide que las ediciones del archivo abierto lleguen a la vista previa.",
        hi: "फ़ाइल ट्री में किसी फ़ोल्डर पर क्लिक करने से अब खुली फ़ाइल के संपादन प्रीव्यू तक पहुँचने से नहीं रुकते।",
        "zh-CN": "在文件树中点击文件夹，不再阻止已打开文件的编辑传到预览。",
      },
      {
        en: "Jumping from the preview to a file in a closed folder opens the folder first.",
        ar: "الانتقال من المعاينة إلى ملف في مجلد مطوي يفتح المجلد أولًا.",
        es: "Saltar desde la vista previa a un archivo de una carpeta cerrada abre primero la carpeta.",
        hi: "प्रीव्यू से किसी बंद फ़ोल्डर की फ़ाइल पर जाने पर पहले फ़ोल्डर खुलता है।",
        "zh-CN": "从预览跳转到已折叠文件夹中的文件时，会先展开该文件夹。",
      },
    ],
  },
  {
    version: "0.5.0",
    date: "2026-10-08",
    title: {
      en: "Faster start, packages kept in your browser",
      ar: "بدء أسرع، والحزم محفوظة في متصفحك",
      es: "Inicio más rápido, paquetes guardados en tu navegador",
      hi: "तेज़ शुरुआत, पैकेज आपके ब्राउज़र में रखे",
      "zh-CN": "启动更快，宏包保存在你的浏览器中",
    },
    items: [
      {
        en: "After install, the TeX Live packages and fonts most arXiv papers use (about 60 MB) download in the background, so opening a project rarely waits on downloads.",
        ar: "بعد التثبيت، تُنزَّل حزم TeX Live وخطوطه التي تستخدمها معظم أوراق arXiv ‏(نحو 60 MB) في الخلفية، فنادرًا ما ينتظر فتح مشروع أي تنزيل.",
        es: "Tras instalarla, los paquetes y fuentes de TeX Live que usan la mayoría de los artículos de arXiv (unos 60 MB) se descargan en segundo plano, así que abrir un proyecto rara vez espera a descargas.",
        hi: "इंस्टॉल के बाद, ज़्यादातर arXiv पेपर जो TeX Live पैकेज और फ़ॉन्ट इस्तेमाल करते हैं (लगभग 60 MB), वे बैकग्राउंड में डाउनलोड होते हैं, इसलिए प्रोजेक्ट खोलते समय शायद ही कभी डाउनलोड का इंतज़ार होता है।",
        "zh-CN": "安装后，大多数 arXiv 论文使用的 TeX Live 宏包和字体（约 60 MB）会在后台下载，因此打开项目很少需要等待下载。",
      },
      {
        en: "Packages already downloaded are reused straight from your browser on every start, without downloading them again.",
        ar: "تُستخدم الحزم المُنزّلة مسبقًا مباشرة من متصفحك عند كل بدء، دون تنزيلها مجددًا.",
        es: "Los paquetes ya descargados se reutilizan directamente desde tu navegador en cada inicio, sin volver a descargarlos.",
        hi: "पहले से डाउनलोड पैकेज हर शुरुआत में सीधे आपके ब्राउज़र से दोबारा इस्तेमाल होते हैं, बिना फिर डाउनलोड किए।",
        "zh-CN": "已下载的宏包在每次启动时都直接从你的浏览器复用，无需重新下载。",
      },
      {
        en: "The package cache has a size limit (300 MB by default; 100 MB or 1 GB in the toolbar popup). Past it, the least recently used packages are removed first. The background download can be turned off there too.",
        ar: "لذاكرة الحزم المؤقتة حد أقصى للحجم (300 MB افتراضيًا؛ 100 MB أو 1 GB من النافذة المنبثقة في شريط الأدوات). عند تجاوزه، تُحذف الحزم الأقل استخدامًا مؤخرًا أولًا. ويمكن إيقاف التنزيل في الخلفية من هناك أيضًا.",
        es: "La caché de paquetes tiene un límite de tamaño (300 MB por defecto; 100 MB o 1 GB en la ventana de la barra de herramientas). Al superarlo, se eliminan primero los paquetes usados hace más tiempo. Allí también se puede desactivar la descarga en segundo plano.",
        hi: "पैकेज कैश की एक आकार सीमा है (डिफ़ॉल्ट 300 MB; टूलबार पॉपअप में 100 MB या 1 GB)। इससे ज़्यादा होने पर सबसे कम हाल में इस्तेमाल हुए पैकेज पहले हटाए जाते हैं। बैकग्राउंड डाउनलोड भी वहीं बंद किया जा सकता है।",
        "zh-CN": "宏包缓存有大小上限（默认 300 MB；可在工具栏弹出窗口中选 100 MB 或 1 GB）。超过后，最久未使用的宏包会先被删除。后台下载也可以在那里关闭。",
      },
      {
        en: "Startup does less work: the package index loads about four times faster, and the typesetter starts its steps in parallel.",
        ar: "يقوم البدء بعمل أقل: يُحمَّل فهرس الحزم أسرع بنحو أربع مرات، ويبدأ المنضّد خطواته بالتوازي.",
        es: "El inicio trabaja menos: el índice de paquetes carga unas cuatro veces más rápido y el compositor empieza sus pasos en paralelo.",
        hi: "शुरुआत में कम काम होता है: पैकेज इंडेक्स लगभग चार गुना तेज़ लोड होता है, और टाइपसेटर अपने चरण साथ-साथ शुरू करता है।",
        "zh-CN": "启动时做的工作更少：宏包索引的加载速度约快四倍，排版器会并行开始各个步骤。",
      },
      {
        en: "This update clears the old package cache once: packages download again the first time they're needed.",
        ar: "يمسح هذا التحديث ذاكرة الحزم القديمة مرة واحدة: تُنزَّل الحزم مجددًا عند أول حاجة إليها.",
        es: "Esta actualización vacía una vez la antigua caché de paquetes: los paquetes se vuelven a descargar la primera vez que hacen falta.",
        hi: "यह अपडेट पुराना पैकेज कैश एक बार साफ़ करता है: पैकेज पहली बार ज़रूरत पड़ने पर फिर से डाउनलोड होते हैं।",
        "zh-CN": "此次更新会清除一次旧的宏包缓存：宏包会在首次需要时重新下载。",
      },
    ],
  },
  {
    version: "0.4.1",
    date: "2026-10-07",
    title: {
      en: "Firefox: projects with figures open again",
      ar: "Firefox: المشاريع التي فيها أشكال تُفتح مجددًا",
      es: "Firefox: los proyectos con figuras vuelven a abrirse",
      hi: "Firefox: चित्रों वाले प्रोजेक्ट फिर खुलते हैं",
      "zh-CN": "Firefox：含图片的项目又能打开了",
    },
    items: [
      {
        en: "In Firefox, a project with figures or other binary files no longer stops at \"Unpacking the project\".",
        ar: "في Firefox، لم يعد المشروع الذي فيه أشكال أو ملفات ثنائية أخرى يتوقف عند «جارٍ فك ضغط المشروع».",
        es: "En Firefox, un proyecto con figuras u otros archivos binarios ya no se detiene en «Descomprimiendo el proyecto».",
        hi: "Firefox में, चित्रों या दूसरी बाइनरी फ़ाइलों वाला प्रोजेक्ट अब “प्रोजेक्ट खोला जा रहा है” पर नहीं रुकता।",
        "zh-CN": "在 Firefox 中，含图片或其他二进制文件的项目不再停在“正在解压项目”。",
      },
      {
        en: "If a project can't be opened, the panel now says why instead of waiting.",
        ar: "إذا تعذّر فتح مشروع، تقول اللوحة الآن السبب بدلًا من الانتظار.",
        es: "Si un proyecto no se puede abrir, el panel ahora dice por qué en lugar de esperar.",
        hi: "अगर कोई प्रोजेक्ट नहीं खुल पाता, तो पैनल अब इंतज़ार करने की बजाय कारण बताता है।",
        "zh-CN": "如果项目无法打开，面板现在会说明原因，而不是一直等待。",
      },
    ],
  },
  {
    version: "0.4.0",
    date: "2026-10-07",
    title: {
      en: "XeLaTeX, figures, and a faster, clearer preview",
      ar: "XeLaTeX، والأشكال، ومعاينة أسرع وأوضح",
      es: "XeLaTeX, figuras y una vista previa más rápida y clara",
      hi: "XeLaTeX, चित्र, और तेज़, साफ़ प्रीव्यू",
      "zh-CN": "XeLaTeX、图片，以及更快、更清晰的预览",
    },
    items: [
      {
        en: "Projects using <b>fontspec</b>, <b>unicode-math</b> or <b>polyglossia</b> now typeset with real XeLaTeX, in your browser: TeX Live's OpenType fonts by name or your own uploaded ones, Arabic, Hebrew, Chinese (xeCJK, ctex).",
        ar: "المشاريع التي تستخدم <b>fontspec</b> أو <b>unicode-math</b> أو <b>polyglossia</b> تُنضَّد الآن باستخدام XeLaTeX حقيقي، في متصفحك: خطوط OpenType من TeX Live بأسمائها أو خطوطك المرفوعة، والعربية والعبرية والصينية (xeCJK، ctex).",
        es: "Los proyectos que usan <b>fontspec</b>, <b>unicode-math</b> o <b>polyglossia</b> se componen ahora con XeLaTeX de verdad, en tu navegador: las fuentes OpenType de TeX Live por su nombre o las tuyas subidas, árabe, hebreo, chino (xeCJK, ctex).",
        hi: "<b>fontspec</b>, <b>unicode-math</b> या <b>polyglossia</b> इस्तेमाल करने वाले प्रोजेक्ट अब असली XeLaTeX से आपके ब्राउज़र में टाइपसेट होते हैं: TeX Live के OpenType फ़ॉन्ट नाम से या आपके अपलोड किए फ़ॉन्ट, अरबी, हिब्रू, चीनी (xeCJK, ctex)।",
        "zh-CN": "使用 <b>fontspec</b>、<b>unicode-math</b> 或 <b>polyglossia</b> 的项目现在用真正的 XeLaTeX 在你的浏览器中排版：可按名称使用 TeX Live 的 OpenType 字体或你上传的字体，支持阿拉伯文、希伯来文、中文（xeCJK、ctex）。",
      },
      { en: "<b>Figures</b> in the instant preview: PNG, JPEG, PDF figures and matplotlib plots, trimmed and clipped." },
      { en: "<b>minted</b> code listings with Pygments' colours, and coloured text (<code>\\textcolor</code>)." },
      {
        en: "A half-typed command no longer turns references into <b>??</b>: the last good pages stay until it is fixed.",
        ar: "لم يعد الأمر المكتوب نصفه يحوّل المراجع إلى <b>??</b>: تبقى آخر صفحات سليمة حتى يُصلَح.",
        es: "Un comando a medio escribir ya no convierte las referencias en <b>??</b>: las últimas páginas correctas se quedan hasta que se arregla.",
        hi: "आधा टाइप किया कमांड अब संदर्भों को <b>??</b> में नहीं बदलता: ठीक होने तक पिछले सही पेज बने रहते हैं।",
        "zh-CN": "输入到一半的命令不再把引用变成 <b>??</b>：在修好之前，会保留上一次正确的页面。",
      },
      {
        en: "Pages drawn as <b>Vector</b> (instant, selectable) or with <b>PDF.js</b>; a highlight that follows your cursor, chosen in the tour.",
        ar: "صفحات مرسومة <b>متجهيًا</b> (فوري، قابل للتحديد) أو باستخدام <b>PDF.js</b>؛ وتمييز يتبع مؤشرك، يُختار في الجولة.",
        es: "Páginas dibujadas como <b>Vector</b> (instantáneo, seleccionable) o con <b>PDF.js</b>; un resaltado que sigue a tu cursor, elegido en el recorrido.",
        hi: "पेज <b>Vector</b> (तुरंत, चुनने योग्य) के रूप में या <b>PDF.js</b> से बनते हैं; आपके कर्सर के साथ चलने वाला हाइलाइट, टूर में चुना गया।",
        "zh-CN": "页面以<b>矢量</b>（即时、可选择）或 <b>PDF.js</b> 绘制；跟随光标的高亮，在导览中选择。",
      },
      {
        en: "Opening a project shows what it is doing, step by step; an idle tab no longer uses any CPU.",
        ar: "يعرض فتح المشروع ما يفعله، خطوة بخطوة؛ ولم يعد التبويب الخامل يستهلك أي قدر من المعالج.",
        es: "Al abrir un proyecto se muestra lo que está haciendo, paso a paso; una pestaña inactiva ya no usa CPU.",
        hi: "प्रोजेक्ट खोलते समय चरण-दर-चरण दिखता है कि क्या हो रहा है; खाली पड़ा टैब अब बिल्कुल CPU नहीं लेता।",
        "zh-CN": "打开项目时会逐步显示正在做什么；空闲的标签页不再占用 CPU。",
      },
    ],
  },
  {
    version: "0.1.0",
    date: "2026-09-30",
    title: {
      en: "⚡ Instant arrives",
      ar: "وصل ⚡ Instant",
      es: "Llega ⚡ Instant",
      hi: "⚡ Instant आ गया",
      "zh-CN": "⚡ Instant 来了",
    },
    items: [
      {
        en: "A live PhiTeX preview in Overleaf's PDF pane: switch between <b>PDF</b> and <b>⚡ Instant</b> (Alt+Shift+P).",
        ar: "معاينة PhiTeX حية في لوحة PDF في Overleaf: بدّل بين <b>PDF</b> و<b>⚡ Instant</b> ‏(Alt+Shift+P).",
        es: "Una vista previa en vivo de PhiTeX en el panel PDF de Overleaf: cambia entre <b>PDF</b> y <b>⚡ Instant</b> (Alt+Shift+P).",
        hi: "Overleaf के PDF पैनल में PhiTeX का लाइव प्रीव्यू: <b>PDF</b> और <b>⚡ Instant</b> के बीच बदलें (Alt+Shift+P)।",
        "zh-CN": "在 Overleaf 的 PDF 窗格中实时预览 PhiTeX：在 <b>PDF</b> 和 <b>⚡ Instant</b> 之间切换（Alt+Shift+P）。",
      },
      {
        en: "The page repaints as you type, usually in a few milliseconds, entirely in your browser.",
        ar: "تُعاد رسم الصفحة أثناء كتابتك، عادةً في بضعة أجزاء من الثانية، بالكامل في متصفحك.",
        es: "La página se redibuja mientras escribes, normalmente en pocos milisegundos, por completo en tu navegador.",
        hi: "पेज आपके लिखते ही दोबारा बनता है, आमतौर पर कुछ मिलीसेकंड में, पूरी तरह आपके ब्राउज़र में।",
        "zh-CN": "页面随你输入重绘，通常只需几毫秒，完全在你的浏览器中。",
      },
      {
        en: "Diagnostics with jump-to-line, selectable text, and PhiTeX's PDF from the download menu.",
        ar: "تشخيص مع الانتقال إلى السطر، ونص قابل للتحديد، وملف PDF من PhiTeX في قائمة التنزيل.",
        es: "Diagnóstico con salto a la línea, texto seleccionable y el PDF de PhiTeX desde el menú de descarga.",
        hi: "पंक्ति पर जाने वाले डायग्नोस्टिक्स, चुनने योग्य टेक्स्ट, और डाउनलोड मेनू से PhiTeX का PDF।",
        "zh-CN": "带跳转到行的诊断、可选择的文字，以及下载菜单中的 PhiTeX PDF。",
      },
    ],
  },
];

/** -1, 0, 1 as `a` is older, the same, newer than `b` (dotted numbers). */
export function compareVersions(a: string, b: string): number {
  const x = a.split(".").map(Number), y = b.split(".").map(Number);
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const d = (x[i] ?? 0) - (y[i] ?? 0);
    if (d) return Math.sign(d);
  }
  return 0;
}

/** The entries newer than `seen` (all of them for an unknown `seen`), up to `current`. */
export function unseen(seen: string | undefined, current: string, news = NEWS): News[] {
  return news.filter((n) => compareVersions(n.version, current) <= 0 && (!seen || compareVersions(n.version, seen) > 0));
}
