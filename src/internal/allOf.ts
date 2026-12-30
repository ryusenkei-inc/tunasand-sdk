/** 型 T の値をすべて並べた一覧（順は手で書く。T にない値と、足りない値は型の誤り。T は文書の列挙の生成の型） */
export const allOf =
  <T extends string | number>() =>
  <const A extends readonly T[]>(values: A & ([T] extends [A[number]] ? unknown : 'missing_values')): A =>
    values;
