import type { ImageAspect, ImageFormat, ImageQuality, MediaCompleted, MediaFailure, MediaFailureCode, MediaReportedUsage, SpeechRequest, SpeechVoice, TranscriptionOutcome, TranscriptionTimestamps } from './types.ts';
import type { AppScope } from '../server/declarations.ts';
import type { ImageInputTokenKind } from '../../gen/app/types.gen.ts';
import {
  DiarizationCapabilitySchema,
  ImageAspectSchema,
  ImageGenerationRequestSchema,
  ImageEditCapabilitySchema,
  ImageFormatSchema,
  ImageMaskCapabilitySchema,
  ImageTransparentCapabilitySchema,
  SpeechFormatSchema,
  SpeechRequestSchema,
  TimestampsCapabilitySchema,
  VocabularyCapabilitySchema,
  VoiceCloneCapabilitySchema,
} from '../../gen/app/schemas.gen.ts';
import type { CodeFetchInit } from '../code.ts';
import type { PortFileReference, PortFileUrl } from './files.ts';
import limits from '@tunasand/spec/definitions/limits.json' with { type: 'json' };

/* メディアのポート（文字起こし、画像の生成、音声の合成）の値（型は文書 app.json の生成。中身に Blob と Uint8Array と関数を持つ型はここで書く） */

/** 能力のキー（マニフェストの provides の capabilities。スキルの requires の capabilities も同じキー） */
export const MEDIA_CAPABILITIES = {
  timestamps: TimestampsCapabilitySchema.const,
  diarization: DiarizationCapabilitySchema.const,
  vocabulary: VocabularyCapabilitySchema.const,
  edit: ImageEditCapabilitySchema.const,
  mask: ImageMaskCapabilitySchema.const,
  transparent: ImageTransparentCapabilitySchema.const,
  clone: VoiceCloneCapabilitySchema.const,
} as const;

/** 上限（生成の枚数は文書の ImageGenerationRequest、1回の合成の文字数は SpeechRequest、AI の画面の音声入力の1回の録音の長さは definitions/limits.json） */
export const MEDIA_LIMITS = { imagesMax: ImageGenerationRequestSchema.properties.count.maximum, speechMaxChars: SpeechRequestSchema.properties.text.maxLength, dictationMaxMs: limits.media.dictation_max_ms } as const;

/** 失敗の理由と区分 */
const MEDIA_FAILURES = {
  too_large: 'permanent',
  unsupported: 'permanent',
  content_rejected: 'permanent',
  credentials: 'permanent',
  usage_limit_reached: 'permanent',
  rate_limited: 'temporary',
  unavailable: 'temporary',
} as const satisfies Readonly<Record<MediaFailureCode, 'temporary' | 'permanent'>>;

/** 提供元の HTTP の状態の失敗のコード（成功は null） */
export function mediaFailureOfStatus(status: number): MediaFailureCode | null {
  if (status >= 200 && status < 300) return null;
  if (status === 401 || status === 403) return 'credentials';
  if (status === 413) return 'too_large';
  if (status === 429) return 'rate_limited';
  if (status >= 500) return 'unavailable';
  return 'unsupported';
}

export const IMAGE_ASPECTS = ImageAspectSchema.enum;
export const IMAGE_FORMATS = ImageFormatSchema.enum;
export const SPEECH_FORMATS = SpeechFormatSchema.enum;

/** 完了のイベント（ポートを uses に書いたアプリの on に配る） */
const MEDIA_COMPLETED_EVENTS = { transcription: 'transcription.completed', image_generation: 'image_generation.completed', speech_synthesis: 'speech_synthesis.completed' } as const satisfies Readonly<Record<MediaCompleted['kind'], string>>;

/** メディアの本体（bytes はバイト数。ホスティングするアプリは、埋め込みの上限を超えるファイルを参照で受け、formRequestOf の部分で送る。source_url を宣言した提供者は署名つき URL でも受ける） */
export type MediaBody = Readonly<{ body: Blob | PortFileReference | PortFileUrl; media_type: string; bytes: number }>;

/** プロバイダーの外への要求（マニフェストの outbound の宣言に当たる要求だけ。鍵はコアが付ける） */
export type MediaEgress = (input: string | URL, init?: CodeFetchInit) => Promise<Response>;

/** 文字起こしの依頼（language は言語のヒント（BCP 47）。vocabulary は固有名詞の綴り） */
export type TranscriptionRequest = Readonly<{ audio: MediaBody; language: string | null; timestamps: TranscriptionTimestamps; diarization: boolean; vocabulary: readonly string[] }>;

/** 画像の生成の依頼（sources は編集の元の画像で、空は生成。mask は塗り替える範囲） */
export type ImageGenerationRequest = Readonly<{ prompt: string; aspect: ImageAspect; quality: ImageQuality; count: number; format: ImageFormat; transparent: boolean; sources: readonly MediaBody[]; mask: MediaBody | null }>;

/** 生成した画像（幅と高さは画素） */
export type GeneratedImage = Readonly<{ body: Uint8Array<ArrayBuffer>; media_type: string; width: number; height: number }>;

/** 画像の生成の結果（tier は提供元の品質の段階の名前で計測の次元、provenance は提供元が来歴の情報を付けたか） */
export type ImageGenerationOutcome = Readonly<{ status: 'succeeded'; images: readonly GeneratedImage[]; model: string; tier: string; provenance: boolean; usage: MediaReportedUsage; input_tokens?: Readonly<Record<ImageInputTokenKind, number>> }> | MediaFailure;

/** 音声の合成の結果（duration_ms は分からなければ null） */
export type SpeechOutcome = Readonly<{ status: 'succeeded'; audio: Readonly<{ body: Uint8Array<ArrayBuffer>; media_type: string; duration_ms: number | null }>; model: string; usage: MediaReportedUsage }> | MediaFailure;

/**
 * 音声と画像のポートのプロバイダーの処理（AppServerParts の provides。上限はマニフェストの provides の limits）
 * - 外への要求は AppServerContext の egress。鍵は Tunasand の送信の関門が付ける
 * - status: processing を返す文字起こしのプロバイダーだけ
 */
export type AppTranscriptionProvider = Readonly<{
  transcribe: (scope: AppScope, request: TranscriptionRequest) => Promise<TranscriptionOutcome>;
  status?: (scope: AppScope, ticket: string) => Promise<TranscriptionOutcome>;
}>;
export type AppImageGenerationProvider = Readonly<{ generate: (scope: AppScope, request: ImageGenerationRequest) => Promise<ImageGenerationOutcome> }>;
export type AppSpeechProvider = Readonly<{
  synthesize: (scope: AppScope, request: SpeechRequest) => Promise<SpeechOutcome>;
  voices: (scope: AppScope) => Promise<readonly SpeechVoice[] | MediaFailure>;
}>;
