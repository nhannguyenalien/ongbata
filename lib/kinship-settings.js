export const kinshipStyles = ['confucian', 'taoist']

export const kinshipLabels = {
  'Ba': ['Ba', 'Ba'],
  'Mẹ': ['Mẹ', 'Mẹ'],
  'Ông': ['Ông', 'Ông'],
  'Bà': ['Bà', 'Bà'],
  'Ông cố': ['Ông cố', 'Ông cố'],
  'Bà cố': ['Bà cố', 'Bà cố'],
  'Ông sơ': ['Cao tổ phụ', 'Ông sơ'],
  'Bà sơ': ['Cao tổ mẫu', 'Bà sơ'],
  'Cao tổ': ['Cao tổ', 'Cao tổ'],
  'Cao cao tổ': ['Cao cao tổ', 'Tổ tiên'],
  'Tiên tổ': ['Tiên tổ', 'Tổ tiên'],
  'Bác': ['Bác', 'Bác'],
  'Bác gái': ['Bác gái', 'Bác gái'],
  'Chú': ['Chú', 'Chú'],
  'Cô': ['Cô', 'Cô'],
  'Cậu': ['Cậu', 'Cậu'],
  'Dì': ['Dì', 'Dì'],
  'Thím': ['Thím', 'Thím'],
  'Mợ': ['Mợ', 'Mợ'],
  'Dượng': ['Dượng', 'Dượng'],
  'Anh rể': ['Anh rể', 'Anh rể'],
  'Chị dâu': ['Chị dâu', 'Chị dâu'],
  'Em rể': ['Em rể', 'Em rể'],
  'Em dâu': ['Em dâu', 'Em dâu'],
}

export function kinshipLabel(key, style, labels) {
  return (Object.hasOwn(labels, key) ? labels[key] : undefined)
    || kinshipLabels[key][style === 'taoist' ? 1 : 0]
}
