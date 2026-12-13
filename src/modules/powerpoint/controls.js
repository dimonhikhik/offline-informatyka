import { button as plainButton } from '../office/shared.js';
import { artwork } from './lucide.js';

// A shared vocabulary for the ribbon, phone sheets, dialogs and command search.
const names={
  'Прямокутник':'RectangleHorizontal','Заокруглений':'SquareRoundCorner','Еліпс':'Circle','Трикутник':'Triangle',
  'Ромб':'Diamond','Стрілка':'MoveRight','Зірка':'Star',
  'Файл':'Folder','Відкрити…':'FolderOpen','Зберегти':'Save','Новий':'FilePlus','Завантажити проєкт':'FileDown',
  'Експорт PowerPoint (.pptx)':'Presentation','Друк / PDF':'Printer','Деталі імпорту':'Info','До каталогу':'ArrowLeft',
  'Поділитися':'Share2','Обрати застосунок':'Share2',
  'Основна':'House','Вставлення':'CirclePlus','Дизайн':'Palette','Переходи':'PanelsLeftBottom','Перехід':'PanelsLeftBottom',
  'Анімація':'Sparkles','Рецензування':'MessagesSquare','Вигляд':'Eye','Ефекти':'Sparkles','Ще':'Ellipsis',
  'Усі команди':'Search','Показ':'Play','Показ слайдів':'Presentation','З початку':'SkipBack','З поточного':'Play',
  'З поточного слайда':'Play','Показ з початку':'SkipBack','Показ з поточного':'Play','Переглянути':'Play',
  'Пауза':'Pause','Автопоказ':'Play','⛶':'Maximize','‹':'ChevronLeft','›':'ChevronRight',
  'Скасувати':'X','Закрити':'X','Готово':'Check','Застосувати':'Check','Додати':'Plus','Редагувати':'Pencil',
  'Новий слайд':'SquarePlus','Додати слайд':'Plus','Слайди':'GalleryHorizontal','Макети':'LayoutTemplate',
  'Макети слайдів':'LayoutTemplate','Дублювати слайд':'CopyPlus','Видалити слайд':'Trash2','Назва слайда':'Heading',
  '← Раніше':'ArrowLeft','Пізніше →':'ArrowRight','Приховати в показі':'EyeOff','Слайд':'Plus',
  'Вставити':'Clipboard','Вставити копію':'Clipboard','Копіювати':'Copy','Вирізати':'Scissors','Дублювати об’єкт':'CopyPlus',
  'Дублювати':'CopyPlus','Видалити':'Trash2','Об’єкт':'SlidersHorizontal','Властивості об’єкта':'SlidersHorizontal',
  'Шари':'Layers','Шари слайда':'Layers','Відкрити шари':'Layers','Шари та вибір':'Layers','Вставити об’єкт':'CirclePlus',
  'Групувати':'Group','Розгрупувати':'Ungroup','Рівень':'Layers','Упорядкувати':'PanelsTopLeft',
  'Вирівняти':'AlignStartVertical','На шар вище':'ArrowUp','На шар нижче':'ArrowDown','На передній план':'BringToFront',
  'На задній план':'SendToBack','Вліво':'AlignStartVertical','Вправо':'AlignEndVertical','Вгору':'AlignStartHorizontal',
  'Вниз':'AlignEndHorizontal','Вгорі':'AlignStartHorizontal','Внизу':'AlignEndHorizontal','Посередині':'AlignCenterHorizontal',
  'По центру слайда':'Crosshair','Лівий край':'AlignStartVertical','Правий край':'AlignEndVertical',
  'Розподілити горизонтально':'AlignHorizontalDistributeCenter','Розподілити вертикально':'AlignVerticalDistributeCenter',
  'Додати посилання':'Link','Змінити посилання':'Link','Розташування':'Move','Стиль':'Paintbrush',
  'Редагувати на слайді':'Pencil','Текстове вікно':'TextCursorInput','Редагувати комірки':'Table2',
  'Опис зображення':'Image','Редагувати діаграму':'ChartColumn','Текст':'Type','Зображення':'Image','Фото':'Image',
  'Фігура':'Shapes','Фігури':'Shapes','WordArt':'TypeOutline','Символи':'Omega','Символ':'Omega','Формула':'Sigma',
  'Emoji':'Smile','Лінія':'Slash','Діаграма':'ChartColumn','Таблиця':'Table2','Аудіо':'Music','Відео':'Video',
  'Бібліотека':'FolderOpen','Комірки':'Table2','Дані':'ChartColumn','Заливка':'PaintBucket','Контур':'SquareDashed',
  'Теми':'SwatchBook','Тло':'PaintBucket','Розмір слайда':'Scaling','Своя тема':'Palette','Шрифт':'Type',
  'Створити тему зі слайда':'Palette','Застосувати шрифт до всіх':'Type','Застосувати тло до всіх':'PaintBucket',
  'Напівжирний':'Bold','Курсив':'Italic','Підкреслений':'Underline','Абзац':'AlignLeft',
  'Ліворуч':'AlignLeft','По центру':'AlignCenter','Праворуч':'AlignRight','За шириною':'AlignJustify',
  'Маркери':'List','Нумерація':'ListOrdered','Автоперехід':'Timer','Порядок':'ListOrdered',
  'Без переходу':'Ban','Згасання':'Blend','Зсув':'MoveRight','Витирання':'Eraser','Розкриття':'FoldHorizontal',
  'Накладання':'Layers','Розчинення':'Grid2X2','Масштаб':'ZoomIn','Без анімації':'Ban','Поява':'Sparkles',
  'Плавна поява':'Blend','Виліт знизу':'MoveUp','Збільшення':'ZoomIn','Переглянути перехід':'Play',
  'Застосувати перехід до всіх':'CheckCheck','Анімації об’єктів':'Sparkles','Переходи між слайдами':'PanelsLeftBottom',
  'Переглянути анімації':'Play','Анімація вибраного об’єкта':'Sparkles','Додати коментар':'MessageSquarePlus',
  'Коментарі':'MessagesSquare','Очистити коментарі':'MessageSquareOff','Видалити всі коментарі':'MessageSquareOff',
  'Пошук':'Search','Знайти й замінити':'Replace','Замінити':'Replace','Замінити все':'ReplaceAll',
  'Нотатки':'NotebookPen','Нотатки під слайдом':'NotebookPen','Нотатки доповідача':'NotebookPen',
  'Огляд слайдів':'LayoutGrid','Огляд усіх слайдів':'LayoutGrid','Огляд':'LayoutGrid',
  'Сітка':'Grid3X3','Лінійки':'Ruler','Зменшити':'ZoomOut','Збільшити':'ZoomIn','100%':'Scan',
  'Прив’язка до об’єктів':'Magnet','Прив’язка під час руху':'Magnet',
  '+':'Plus','−':'Minus','⌄':'ChevronDown','⌃':'ChevronUp','✕':'X','↑':'ArrowUp','↓':'ArrowDown',
  '+ Категорія':'Plus','Додати діаграму':'ChartColumn','Зберегти тему':'Save'
};

export function icon(name){
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
  for(const [key,value] of Object.entries({viewBox:'0 0 24 24',width:18,height:18,fill:'none',stroke:'currentColor',
    'stroke-linecap':'round','stroke-linejoin':'round','stroke-width':1.85,'aria-hidden':'true',focusable:'false',class:'ppt-icon'})){
    svg.setAttribute(key,value);
  }
  // Only constant local Lucide geometry, never presentation or file data.
  svg.innerHTML=artwork[name]||artwork.CirclePlus;
  return svg;
}

export function decorate(node,label=node.textContent,name=names[label]){
  if(!name||!Object.hasOwn(artwork,name))return node;
  if(['+','−','⌄','⌃','✕','↑','↓','⛶','‹','›','B','I','U'].includes(label)){
    node.replaceChildren(icon(name));
    node.title=node.title||node.getAttribute('aria-label')||label;
  }else{
    node.replaceChildren(icon(name),label.replace(/^← | →$|^\+ /g,''));
  }
  return node;
}

export function button(label,action,attrs={}){
  const node=plainButton(label,action,attrs);
  if(!label||attrs.className==='ppt-symbol')return node;
  return decorate(node,label,attrs['data-icon']||names[label]);
}
