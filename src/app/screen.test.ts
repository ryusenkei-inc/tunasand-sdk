import { describe, expectTypeOf, it } from 'vitest';
import type { RemoteComponentName, RemoteCondition, RemoteProps } from './screen.ts';

/** 値が never になる部品の属性（部品の名前と属性の名前） */
type NeverProps = { [N in RemoteComponentName]: { [K in keyof RemoteProps<N>]-?: [Exclude<RemoteProps<N>[K], undefined>] extends [never] ? `${N}.${K & string}` : never }[keyof RemoteProps<N>] }[RemoteComponentName];

describe('部品の属性の型', () => {
  it('どの部品の属性も値の型が never にならないこと', () => {
    expectTypeOf<NeverProps>().toEqualTypeOf<never>();
  });

  it('条件の属性はセグメントの条件の型であること', () => {
    expectTypeOf<RemoteProps<'SegmentConditionField'>['value']>().toEqualTypeOf<RemoteCondition>();
  });

  it('listの属性は項目の形を保つこと', () => {
    expectTypeOf<RemoteProps<'Steps'>['items'][number]['label']>().toEqualTypeOf<string>();
    expectTypeOf<NonNullable<RemoteProps<'ListScreen'>['actions']>[number]['label']>().toEqualTypeOf<string>();
  });
});
