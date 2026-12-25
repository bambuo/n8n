import en from './lang/en';
import zhCN from './lang/zh-CN';

const placeholders = (value: string) =>
	[...new Set(value.match(/\{[a-zA-Z0-9_]+\}/g) ?? [])].sort();

describe('zh-CN locale catalog', () => {
	it('has the same keys as the English catalog', () => {
		expect(Object.keys(zhCN).sort()).toEqual(Object.keys(en).sort());
	});

	it('keeps the placeholders of every message', () => {
		for (const [key, enValue] of Object.entries(en)) {
			expect(zhCN[key], key).toBeTypeOf('string');
			expect(placeholders(zhCN[key]), key).toEqual(placeholders(enValue));
		}
	});

	it('uses one plural form and no pipe', () => {
		for (const [key, value] of Object.entries(zhCN)) {
			expect(value, key).not.toContain('|');
			expect(value.trim(), key).not.toBe('');
		}
	});
});
