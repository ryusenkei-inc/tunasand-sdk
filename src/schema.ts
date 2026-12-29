/* 公開の SDK のエントリポイント schema: コンテンツスキーマの定義と変更の規則、値の検査と読み取り（本体はこの入口を書き出す）、税の計算
   getSchema の応答の schema はサーバーが保存の形を今の形に読み替えた値（collectionSchemaOf） */
export * from './schema/index.ts';
export { bundledTaxRates, consumerPriceOf, type CountryTaxRules, DEFAULT_TAX_BEHAVIOR, DEFAULT_TAX_CATEGORY, type DocumentTax, type DocumentTaxOptions, type DocumentTaxProblem, documentTax, isDocumentTaxProblem, isTaxable, isTaxBehavior, isTaxCategory, isTaxRate, isTaxRounding, netOfInclusive, purchaseDeductionPct, TAX_BEHAVIORS, TAX_CATEGORIES, TAX_NOTES, TAX_ROUNDINGS, TAX_RULES, TAXABLE_CATEGORIES, type TaxableCategory, type TaxBehavior, type TaxBucket, type TaxCategory, type TaxedPrice, taxInside, type TaxLine, type TaxNote, taxOn, type TaxRates, type TaxRateRow, type TaxRateSource, type TaxRounding, taxRulesOf, withholdingTax } from './money/index.ts';
export { taxCategoryName, taxNoteText, taxRateText } from './money/index.ts';
