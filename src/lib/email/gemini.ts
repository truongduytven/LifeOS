import type { EmailImportance } from '@/types/lifeos';

export interface EmailForClassification {
  index: number;
  accountLabel: string;
  senderName: string;
  senderEmail: string;
  subject: string;
  snippet: string;
  receivedAt: string;
}

export interface EmailClassificationResult {
  index: number;
  importance: EmailImportance;
  summary: string;
  reason: string;
  category: string;
}

const VALID_IMPORTANCE = new Set<EmailImportance>(['urgent', 'important', 'normal', 'low']);
const VALID_CATEGORIES = new Set([
  'work',
  'finance',
  'security',
  'schedule',
  'personal',
  'newsletter',
  'other',
]);

function fallbackClassify(item: EmailForClassification): EmailClassificationResult {
  const hay = `${item.subject} ${item.senderEmail} ${item.snippet}`.toLowerCase();
  let importance: EmailImportance = 'normal';
  let category = 'other';
  let reason = 'Phân loại mặc định (chưa có kết quả từ Gemini)';

  if (
    /khẩn|urgent|asap|deadline|hạn chót|bảo mật|security alert|đăng nhập lạ|mã xác minh|otp/.test(
      hay
    )
  ) {
    importance = 'urgent';
    category = /bảo mật|security|otp|mã xác minh/.test(hay) ? 'security' : 'work';
    reason = 'Chứa từ khóa khẩn cấp hoặc cảnh báo bảo mật';
  } else if (
    /hóa đơn|invoice|payment|thanh toán|ngân hàng|bank|lịch họp|meeting|interview|phỏng vấn|hợp đồng|contract|báo cáo/.test(
      hay
    )
  ) {
    importance = 'important';
    category = /hóa đơn|invoice|payment|thanh toán|ngân hàng|bank/.test(hay)
      ? 'finance'
      : 'work';
    reason = 'Liên quan đến công việc, tài chính hoặc lịch hẹn';
  } else if (/unsubscribe|quảng cáo|khuyến mãi|sale|newsletter|digest|no-reply/.test(hay)) {
    importance = 'low';
    category = 'newsletter';
    reason = 'Bản tin hoặc thông báo tự động';
  }

  const shortSnippet = item.snippet.replace(/\s+/g, ' ').trim().slice(0, 180);
  return {
    index: item.index,
    importance,
    summary: shortSnippet || item.subject,
    reason,
    category,
  };
}

export async function classifyEmailsWithGemini(
  items: EmailForClassification[]
): Promise<{ results: Map<number, EmailClassificationResult>; warning?: string }> {
  const results = new Map<number, EmailClassificationResult>();
  if (items.length === 0) return { results };

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    for (const item of items) {
      results.set(item.index, fallbackClassify(item));
    }
    return {
      results,
      warning: 'Chưa cấu hình GEMINI_API_KEY, đang dùng phân loại theo từ khóa cơ bản.',
    };
  }

  const model = process.env.GEMINI_MODEL?.trim() || 'gemini-2.5-flash';
  const BATCH_SIZE = 15;
  let warning: string | undefined;

  for (let start = 0; start < items.length; start += BATCH_SIZE) {
    const batch = items.slice(start, start + BATCH_SIZE);

    const prompt = [
      'Bạn là trợ lý phân loại email cá nhân và công việc cho người dùng Việt Nam.',
      'Với mỗi email trong danh sách JSON bên dưới, hãy đánh giá mức độ quan trọng và tóm tắt ngắn gọn bằng tiếng Việt.',
      '',
      'Quy ước mức độ importance:',
      '- "urgent": Cần xử lý gấp trong ngày (deadline sát, sự cố hệ thống, yêu cầu trực tiếp từ sếp/khách hàng, cảnh báo bảo mật tài khoản, vé máy bay/lịch hẹn sắp diễn ra).',
      '- "important": Quan trọng cần đọc trong ngày (trao đổi công việc từ đồng nghiệp/đối tác, hóa đơn/biến động ngân hàng/thanh toán, thông báo nhân sự/hợp đồng, lịch họp mới).',
      '- "normal": Thông tin tham khảo thông thường, thông báo công cụ không gấp, cập nhật trạng thái đơn hàng.',
      '- "low": Quảng cáo, khuyến mãi, bản tin newsletter, thông báo mạng xã hội, spam.',
      '',
      'Quy ước category: chỉ chọn 1 trong: "work", "finance", "security", "schedule", "personal", "newsletter", "other".',
      'Yêu cầu summary: tóm tắt rõ ý chính trong 1-2 câu tiếng Việt (tối đa 200 ký tự), giọng văn trung lập, không dùng emoji.',
      'Yêu cầu reason: 1 câu ngắn (tối đa 100 ký tự) giải thích lý do xếp mức độ quan trọng.',
      '',
      'Trả về JSON array gồm các object có đúng các trường: index (number), importance (string), summary (string), reason (string), category (string).',
      '',
      'Danh sách email:',
      JSON.stringify(
        batch.map((b) => ({
          index: b.index,
          account: b.accountLabel,
          from: b.senderName ? `${b.senderName} <${b.senderEmail}>` : b.senderEmail,
          subject: b.subject,
          snippet: b.snippet.slice(0, 750),
          receivedAt: b.receivedAt,
        }))
      ),
    ].join('\n');

    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
        model
      )}:generateContent?key=${encodeURIComponent(apiKey)}`;

      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: prompt }] }],
          generationConfig: {
            temperature: 0.2,
            responseMimeType: 'application/json',
          },
        }),
        signal: AbortSignal.timeout(25000),
      });

      if (!response.ok) {
        const errText = await response.text().catch(() => '');
        throw new Error(`Gemini HTTP ${response.status}: ${errText.slice(0, 200)}`);
      }

      const data = await response.json();
      const rawText: string =
        data?.candidates?.[0]?.content?.parts?.[0]?.text || '[]';
      const parsed = JSON.parse(rawText);

      if (Array.isArray(parsed)) {
        for (const entry of parsed) {
          const idx = Number(entry?.index);
          if (Number.isNaN(idx)) continue;
          const imp = VALID_IMPORTANCE.has(entry?.importance)
            ? (entry.importance as EmailImportance)
            : 'normal';
          const cat = VALID_CATEGORIES.has(entry?.category)
            ? String(entry.category)
            : 'other';
          results.set(idx, {
            index: idx,
            importance: imp,
            summary: String(entry?.summary || '').trim().slice(0, 350),
            reason: String(entry?.reason || '').trim().slice(0, 200),
            category: cat,
          });
        }
      }
    } catch (err: any) {
      console.error('Gemini classification error:', err);
      warning = `Lỗi gọi Gemini API (${err?.message || 'unknown'}), đã dùng phân loại dự phòng.`;
    }

    // Fill any missing items in this batch with fallback
    for (const item of batch) {
      if (!results.has(item.index)) {
        results.set(item.index, fallbackClassify(item));
      }
    }
  }

  return { results, warning };
}
