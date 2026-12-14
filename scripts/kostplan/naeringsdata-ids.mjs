// 4163: FoodID'er, som appen og skillen kan bruge: koblingen fra lokale navne og hele Frida-kataloget.
import { LOKAL_TIL_FRIDA } from '../../src/entropi2/kostplan/foedevarer/naeringsdataKobling.mjs'
import { EXTENDED_COACH_FOODS } from '../../src/entropi2/kostplan/foedevarer/frida55Extended.mjs'

const ids = new Set(Object.values(LOKAL_TIL_FRIDA).map(k => k.foodId))
for (const food of EXTENDED_COACH_FOODS) if (food.id.startsWith('frida55:')) ids.add(Number(food.id.slice(8)))
console.log(JSON.stringify([...ids].sort((a, b) => a - b)))
