import { createI18n } from 'vue-i18n';

import en from './en.json';
import zhCN from './zh-CN.json';

function flatten(messages: object, prefix = '', out: Record<string, unknown> = {}) {
	for (const [key, value] of Object.entries(messages)) {
		const path = prefix ? `${prefix}.${key}` : key;
		if (typeof value === 'object' && value !== null) flatten(value, path, out);
		else out[path] = value;
	}
	return out;
}

const placeholders = (value: string) =>
	[...new Set(value.match(/\{[a-zA-Z0-9_]+\}/g) ?? [])].sort();

describe('zh-CN.json', () => {
	const i18n = createI18n({
		legacy: false,
		locale: 'zh-CN',
		fallbackLocale: 'en',
		messages: { en, 'zh-CN': zhCN },
	});
	const enMessages = flatten(en);
	const zhMessages = flatten(zhCN);

	afterAll(() => i18n.dispose());

	it('has the same keys as en.json', () => {
		expect(Object.keys(zhMessages).sort()).toEqual(Object.keys(enMessages).sort());
	});

	it('compiles every message', () => {
		for (const path of Object.keys(zhMessages)) {
			expect(() => i18n.global.t(path)).not.toThrow();
		}
	});

	it('keeps the placeholders of every message', () => {
		for (const [path, enValue] of Object.entries(enMessages)) {
			expect(typeof enValue, path).toBe('string');
			const enText = enValue as string;
			const zhText = zhMessages[path];
			expect(typeof zhText, path).toBe('string');
			const enPlaceholders = placeholders(enText);
			const zhPlaceholders = placeholders(zhText as string);
			expect(
				enPlaceholders.filter((placeholder) => !zhPlaceholders.includes(placeholder)),
				path,
			).toEqual([]);
			// A plural message in English repeats its placeholders. The Chinese form can add
			// {count} when the English forms have no count placeholder, for example "Day | Days".
			const allowedExtra = enText.includes('|') ? ['{count}'] : [];
			expect(
				zhPlaceholders.filter(
					(placeholder) =>
						!enPlaceholders.includes(placeholder) && !allowedExtra.includes(placeholder),
				),
				path,
			).toEqual([]);
		}
	});

	it('keeps linked messages unchanged', () => {
		for (const [path, enValue] of Object.entries(enMessages)) {
			if (typeof enValue === 'string' && enValue.startsWith('@:')) {
				expect(zhMessages[path], path).toBe(enValue);
			}
		}
	});
});
