import { createLatexProject, type LatexFile } from './project'

const article = String.raw`\documentclass[11pt]{article}
\usepackage[T1]{fontenc}
\usepackage[utf8]{inputenc}
\usepackage[margin=1in]{geometry}
\usepackage{amsmath,graphicx,hyperref}
\title{My next project}
\author{Your name}
\date{\today}
\begin{document}
\maketitle
\section{Introduction}
Start writing here. You can edit this source, add files, and compile a real PDF.
\section{Mathematics}
\begin{equation}
E = mc^2
\end{equation}
\section{Next steps}
Add your ideas and make this document your own.
\end{document}`

const cv = String.raw`\documentclass[10pt,a4paper]{article}
\usepackage[T1]{fontenc}
\usepackage[utf8]{inputenc}
\usepackage[margin=1.7cm]{geometry}
\usepackage{hyperref}
\pagestyle{empty}
\setlength{\parindent}{0pt}
\begin{document}
{\LARGE\bfseries Your name}\\[5pt]
Your role \quad | \quad Your city\\
\href{mailto:you@example.com}{you@example.com} \quad | \quad Your phone
\section*{Profile}
Write a short, truthful summary of your experience and the role you are looking for.
\section*{Experience}
\textbf{Job title --- Company}\hfill Dates\\
City, Country
\begin{itemize}
\item Describe your responsibilities and a real result.
\item Add another relevant contribution.
\end{itemize}
\section*{Education}
\textbf{Degree --- School}\hfill Dates\\
Relevant coursework or project.
\section*{Skills}
List your technical skills, tools, and languages.
\end{document}`

const arabic = String.raw`\documentclass[12pt,a4paper]{article}
\usepackage[margin=2cm]{geometry}
\usepackage{fontspec}
\usepackage{polyglossia}
\XeTeXgenerateactualtext=1
\setmainlanguage{arabic}
\setotherlanguage{english}
\setmainfont{lmroman12-regular.otf}
\newfontfamily\arabicfont[Path=./,Script=Arabic,AutoFakeBold=1.5]{Amiri-Regular.ttf}
\newfontfamily\englishfont{lmroman12-regular.otf}
\title{مشروعي الجديد}
\author{اسمك}
\date{}
\begin{document}
\maketitle
\section{مقدمة}
يمكنك تحرير هذا المستند بالعربية، ثم إنشاء ملف PDF مباشرة في المتصفح.
\section{الخطوات القادمة}
أضف المحتوى الخاص بك واحفظ مشروعك على جهازك.
\end{document}`

export type LatexTemplate = 'article' | 'cv' | 'arabic'
export async function loadArabicLatexFont(): Promise<LatexFile[]> {
  const [font, license] = await Promise.all([
    fetch('/fonts/Amiri-Regular.ttf'),
    fetch('/licenses/amiri-ofl.txt'),
  ])
  if (!font.ok) throw new Error('The Arabic font could not be loaded. Please try again.')
  if (!license.ok) throw new Error('The font license could not be loaded. Please try again.')
  return [
    { path: 'Amiri-Regular.ttf', bytes: new Uint8Array(await font.arrayBuffer()) },
    { path: 'LICENSE-Amiri.txt', text: await license.text() },
  ]
}

export async function newLatexTemplate(template: LatexTemplate = 'article') {
  const project = createLatexProject(
    [
      { path: 'main.tex', text: template === 'cv' ? cv : template === 'arabic' ? arabic : article },
      ...(template === 'arabic' ? await loadArabicLatexFont() : []),
    ],
    template === 'cv' ? 'My CV' : template === 'arabic' ? 'مستند عربي' : 'My document',
  )
  return project
}
