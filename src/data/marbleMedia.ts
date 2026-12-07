import carraraImg from '../assets/images/marble_carrara_white_1796624344984.jpg';
import calacattaImg from '../assets/images/marble_calacatta_gold_1796624345475.jpg';
import emperadorImg from '../assets/images/marble_emperador_dark_1796624345284.jpg';
import neroImg from '../assets/images/marble_nero_marquina_1796624346418.jpg';
import travertineImg from '../assets/images/marble_travertine_beige_1796624345287.jpg';

export interface MarbleVisual {
  image: string;
  swatchClass: string;
  label: string;
}

export function getMarbleVisual(name: string, categoryName: string): MarbleVisual {
  const combined = `${name} ${categoryName}`.toLowerCase();

  if (
    combined.includes('أسود') ||
    combined.includes('جلاكسي') ||
    combined.includes('ماركينا') ||
    combined.includes('مغنسيوم') ||
    combined.includes('بلاك')
  ) {
    return {
      image: neroImg,
      swatchClass: 'bg-zinc-900',
      label: 'رخام وجرانيت داكن',
    };
  }

  if (
    combined.includes('دارك') ||
    combined.includes('أمبرادور') ||
    combined.includes('امبرادور') ||
    combined.includes('مارون') ||
    combined.includes('براون') ||
    combined.includes('بوردو')
  ) {
    return {
      image: emperadorImg,
      swatchClass: 'bg-amber-950',
      label: 'رخام بني وإمبرادور',
    };
  }

  if (
    combined.includes('كلكتا') ||
    combined.includes('أونكس') ||
    combined.includes('عماني') ||
    combined.includes('كريم') ||
    combined.includes('سانتو') ||
    combined.includes('بوتشينو')
  ) {
    return {
      image: calacattaImg,
      swatchClass: 'bg-amber-100',
      label: 'رخام عروق ذهبية وكريمي',
    };
  }

  if (
    combined.includes('ترافرتين') ||
    combined.includes('أنتايك') ||
    combined.includes('بيج') ||
    combined.includes('تاندرا') ||
    combined.includes('موكا')
  ) {
    return {
      image: travertineImg,
      swatchClass: 'bg-stone-300',
      label: 'ترافرتين وحجر طبيعي',
    };
  }

  return {
    image: carraraImg,
    swatchClass: 'bg-stone-100',
    label: 'رخام أبيض وكرارة',
  };
}
