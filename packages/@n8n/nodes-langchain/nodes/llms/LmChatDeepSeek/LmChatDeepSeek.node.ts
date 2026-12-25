import { ChatOpenAI, type ClientOptions } from '@langchain/openai';
import {
	getProxyAgent,
	aiClientFetch,
	makeN8nLlmFailedAttemptHandler,
	N8nLlmTracing,
	getConnectionHintNoticeField,
} from '@n8n/ai-utilities';
import {
	NodeConnectionTypes,
	type INodeProperties,
	type INodeType,
	type INodeTypeDescription,
	type ISupplyDataFunctions,
	type SupplyData,
} from 'n8n-workflow';

import { getRequiredApiKey } from '@utils/helpers';
import {
	bearerAuthHeaders,
	getOpenAiClientIdentity,
	withoutHostEnvHeaders,
} from '@utils/host-env-guard';
import { MODEL_SELECTION_HINT } from '@utils/model-builder-hints';

import type { OpenAICompatibleCredential } from '../../../types/types';
import { openAiFailedAttemptHandler } from '../../vendors/OpenAi/helpers/error-handling';

const modelProperty: INodeProperties = {
	displayName: 'Model',
	name: 'model',
	type: 'options',
	description:
		'The model which will generate the completion. <a href="https://api-docs.deepseek.com/quick_start/pricing">Learn more</a>.',
	typeOptions: {
		loadOptions: {
			routing: {
				request: {
					method: 'GET',
					url: '/models',
				},
				output: {
					postReceive: [
						{
							type: 'rootProperty',
							properties: {
								property: 'data',
							},
						},
						{
							type: 'setKeyValue',
							properties: {
								name: '={{$responseItem.id}}',
								value: '={{$responseItem.id}}',
							},
						},
						{
							type: 'sort',
							properties: {
								key: 'name',
							},
						},
					],
				},
			},
		},
	},
	routing: {
		send: {
			type: 'body',
			property: 'model',
		},
	},
	default: '',
};

export class LmChatDeepSeek implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'DeepSeek Chat Model',

		name: 'lmChatDeepSeek',
		icon: 'file:deepseek.svg',
		group: ['transform'],
		version: [1, 1.1],
		description: 'For advanced usage with an AI chain',
		defaults: {
			name: 'DeepSeek Chat Model',
		},
		codex: {
			categories: ['AI'],
			subcategories: {
				AI: ['Language Models', 'Root Nodes'],
				'Language Models': ['Chat Models (Recommended)'],
			},
			resources: {
				primaryDocumentation: [
					{
						url: 'https://docs.n8n.io/integrations/builtin/cluster-nodes/sub-nodes/n8n-nodes-langchain.lmchatdeepseek/',
					},
				],
			},
		},

		inputs: [],

		outputs: [NodeConnectionTypes.AiLanguageModel],
		outputNames: ['Model'],
		credentials: [
			{
				name: 'deepSeekApi',
				required: true,
			},
		],
		requestDefaults: {
			ignoreHttpStatusErrors: true,
			baseURL: '={{ $credentials?.url }}',
		},
		properties: [
			getConnectionHintNoticeField([NodeConnectionTypes.AiChain, NodeConnectionTypes.AiAgent]),
			{
				displayName:
					'If using JSON response format, you must include word "json" in the prompt in your chain or agent. Also, make sure to select latest models released post November 2023.',
				name: 'notice',
				type: 'notice',
				default: '',
				displayOptions: {
					show: {
						'/options.responseFormat': ['json_object'],
					},
				},
			},
			{
				...modelProperty,
				default: 'deepseek-chat',
				builderHint: {
					propertyHint:
						'Choose deepseek-chat or deepseek-reasoner according to the task. Confirm their current capabilities in the provider documentation instead of assuming a fixed underlying version. ' +
						MODEL_SELECTION_HINT,
				},
				displayOptions: { show: { '@version': [1] } },
			},
			{
				...modelProperty,
				default: 'deepseek-flash',
				builderHint: {
					propertyHint:
						'Choose deepseek-flash for most tasks, or deepseek-v4-pro for harder reasoning. ' +
						MODEL_SELECTION_HINT,
				},
				displayOptions: { show: { '@version': [{ _cnd: { gte: 1.1 } }] } },
			},
			{
				displayName: 'Options',
				name: 'options',
				placeholder: 'Add Option',
				description: 'Additional options to add',
				type: 'collection',
				default: {},
				options: [
					{
						displayName: 'Frequency Penalty',
						name: 'frequencyPenalty',
						default: 0,
						typeOptions: { maxValue: 2, minValue: -2, numberPrecision: 1 },
						description:
							"Deprecated by DeepSeek and ignored in current models. Positive values penalize new tokens based on their existing frequency in the text so far.",
						type: 'number',
					},
					{
						displayName: 'Log Probabilities',
						name: 'logprobs',
						default: false,
						description: 'Whether to return log probabilities of the output tokens',
						type: 'boolean',
					},
					{
						displayName: 'Maximum Number of Tokens',
						name: 'maxTokens',
						default: -1,
						description:
							'The maximum number of tokens to generate in the completion. DeepSeek supports 1 to 393216 tokens.',
						type: 'number',
						typeOptions: {
							maxValue: 393216,
						},
					},
					{
						displayName: 'Presence Penalty',
						name: 'presencePenalty',
						default: 0,
						typeOptions: { maxValue: 2, minValue: -2, numberPrecision: 1 },
						description:
							"Deprecated by DeepSeek and ignored in current models. Positive values penalize new tokens based on whether they appear in the text so far.",
						type: 'number',
					},
					{
						displayName: 'Reasoning Effort',
						name: 'reasoningEffort',
						default: 'high',
						type: 'options',
						options: [
							{
								name: 'None',
								value: 'none',
								description: 'Disable thinking',
							},
							{
								name: 'Low',
								value: 'low',
							},
							{
								name: 'High',
								value: 'high',
							},
							{
								name: 'Max',
								value: 'max',
							},
						],
						description:
							'Thinking effort for supported models. None disables thinking. Thinking Mode takes precedence when both are set.',
					},
					{
						displayName: 'Response Format',
						name: 'responseFormat',
						default: 'text',
						type: 'options',
						options: [
							{
								name: 'Text',
								value: 'text',
								description: 'Regular text response',
							},
							{
								name: 'JSON',
								value: 'json_object',
								description:
									'Enables JSON mode, which should guarantee the message the model generates is valid JSON',
							},
						],
					},
					{
						displayName: 'Safety Check Level',
						name: 'safetyCheckLevel',
						default: 'low',
						type: 'options',
						options: [
							{
								name: 'Low',
								value: 'low',
								description: 'Default safety check behavior',
							},
							{
								name: 'High',
								value: 'high',
								description: 'Enable basic high-level risk control',
							},
						],
						description: 'Safety check level for the request',
					},
					{
						displayName: 'Sampling Temperature',
						name: 'temperature',
						default: 1,
						typeOptions: { maxValue: 2, minValue: 0, numberPrecision: 1 },
						description:
							'Controls randomness. DeepSeek ignores this option in thinking mode.',
						type: 'number',
					},
					{
						displayName: 'Stop Sequences',
						name: 'stop',
						default: '',
						description:
							'Stop sequences separated by commas. Up to 16 sequences, each up to 512 bytes.',
						type: 'string',
					},
					{
						displayName: 'Thinking Mode',
						name: 'thinkingMode',
						default: 'enabled',
						type: 'options',
						options: [
							{
								name: 'Enabled',
								value: 'enabled',
								description: 'Use thinking mode',
							},
							{
								name: 'Disabled',
								value: 'disabled',
								description: 'Disable thinking mode',
							},
						],
						description:
							'Whether to use thinking mode. Disabled turns off reasoning tokens. Takes precedence over Reasoning Effort.',
					},
					{
						displayName: 'Timeout',
						name: 'timeout',
						default: 360000,
						description: 'Maximum amount of time a request is allowed to take in milliseconds',
						type: 'number',
					},
					{
						displayName: 'Top Log Probabilities',
						name: 'topLogprobs',
						default: 0,
						typeOptions: { maxValue: 20, minValue: 0 },
						description: 'Number of most likely tokens to return at each position. Requires Log Probabilities.',
						type: 'number',
					},
					{
						displayName: 'Max Retries',
						name: 'maxRetries',
						default: 2,
						description: 'Maximum number of retries to attempt',
						type: 'number',
					},
					{
						displayName: 'Top P',
						name: 'topP',
						default: 1,
						typeOptions: { maxValue: 1, minValue: 0, numberPrecision: 1 },
						description:
							'Controls diversity via nucleus sampling: 0.5 means half of all likelihood-weighted options are considered. We generally recommend altering this or temperature but not both.',
						type: 'number',
					},
					{
						displayName: 'User ID',
						name: 'userId',
						default: '',
						description: 'Custom user identifier for safety review and cache isolation. Up to 512 bytes.',
						type: 'string',
					},
				],
			},
		],
	};

	async supplyData(this: ISupplyDataFunctions, itemIndex: number): Promise<SupplyData> {
		const credentials = await this.getCredentials<OpenAICompatibleCredential>('deepSeekApi');

		const modelName = this.getNodeParameter('model', itemIndex) as string;

		const options = this.getNodeParameter('options', itemIndex, {}) as {
			frequencyPenalty?: number;
			logprobs?: boolean;
			maxTokens?: number;
			maxRetries: number;
			reasoningEffort?: 'none' | 'low' | 'high' | 'max';
			safetyCheckLevel?: 'low' | 'high';
			stop?: string;
			thinkingMode?: 'enabled' | 'disabled';
			timeout: number;
			topLogprobs?: number;
			presencePenalty?: number;
			temperature?: number;
			topP?: number;
			responseFormat?: 'text' | 'json_object';
			userId?: string;
		};

		const {
			thinkingMode,
			reasoningEffort,
			stop,
			logprobs,
			topLogprobs,
			userId,
			safetyCheckLevel,
			...chatOptions
		} = options;

		const modelKwargs: Record<string, unknown> = {};
		if (options.responseFormat) {
			modelKwargs.response_format = { type: options.responseFormat };
		}
		if (thinkingMode) {
			modelKwargs.thinking = { type: thinkingMode };
		}
		if (reasoningEffort) {
			modelKwargs.reasoning_effort = reasoningEffort;
		}
		if (stop) {
			const sequences = stop
				.split(',')
				.map((sequence) => sequence.trim())
				.filter((sequence) => sequence !== '');
			if (sequences.length > 0) {
				modelKwargs.stop = sequences.length === 1 ? sequences[0] : sequences;
			}
		}
		if (logprobs !== undefined) {
			modelKwargs.logprobs = logprobs;
		}
		if (topLogprobs !== undefined) {
			modelKwargs.top_logprobs = topLogprobs;
		}
		if (userId) {
			modelKwargs.user_id = userId;
		}
		if (safetyCheckLevel) {
			modelKwargs.safety_check = { level: safetyCheckLevel };
		}

		const timeout = options.timeout;
		const configuration: ClientOptions = {
			baseURL: credentials.url || 'https://api.deepseek.com',
			fetch: withoutHostEnvHeaders(aiClientFetch, bearerAuthHeaders(credentials.apiKey)),
			...getOpenAiClientIdentity(),
			fetchOptions: {
				dispatcher: getProxyAgent(
					credentials.url || 'https://api.deepseek.com',
					{
						headersTimeout: timeout,
						bodyTimeout: timeout,
					},
					this.helpers.getSecureEgressFilter(),
				),
			},
		};

		const model = new ChatOpenAI({
			apiKey: getRequiredApiKey(this.getNode(), credentials.apiKey),
			model: modelName,
			...chatOptions,
			timeout,
			maxRetries: options.maxRetries ?? 2,
			configuration,
			callbacks: [new N8nLlmTracing(this)],
			modelKwargs: Object.keys(modelKwargs).length > 0 ? modelKwargs : undefined,
			onFailedAttempt: makeN8nLlmFailedAttemptHandler(this, openAiFailedAttemptHandler),
		});

		return {
			response: model,
		};
	}
}
