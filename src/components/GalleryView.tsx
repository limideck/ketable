import { FileText, Plus } from 'lucide-react';
import type {
  DataTable,
  FieldSchema,
  TableRecord,
  TableView,
  TeamMember,
} from '../types';
import { isAttachmentList, isEmptyCell } from '../utils/tableEngine';
import { AttachmentThumb, CellDisplay } from './CellRenderer';

interface GalleryViewProps {
  fields: FieldSchema[];
  records: TableRecord[];
  view: TableView;
  members: TeamMember[];
  allTables: DataTable[];
  onAddRecord: () => void;
  onOpenDetail: (recordId: string) => void;
}

const FALLBACK_GRADIENTS = [
  'from-[#EEF2F6] to-[#E2E8F0]',
  'from-[#EBF2FF] to-[#E0EAFF]',
  'from-[#F0F4F3] to-[#E3ECE8]',
  'from-[#F3F2F8] to-[#E7E4F3]',
];

export function GalleryView({
  fields,
  records,
  view,
  members,
  allTables,
  onAddRecord,
  onOpenDetail,
}: GalleryViewProps) {
  const primaryField = fields.find((f) => f.isPrimary) ?? fields[0];
  const coverField =
    fields.find((f) => f.id === view.galleryCoverFieldId) ??
    fields.find((f) => f.type === 'attachment');

  const metaFields = fields.filter((f) => {
    if (f.id === primaryField?.id) return false;
    if (f.id === coverField?.id) return false;
    if (view.galleryVisibleFieldIds && view.galleryVisibleFieldIds.length > 0) {
      return view.galleryVisibleFieldIds.includes(f.id);
    }
    return true;
  });

  return (
    <div className="flex-1 overflow-y-auto bg-[#F5F6F7] p-6">
      <div className="max-w-[1400px] mx-auto">
        {records.length === 0 ? (
          <div className="py-20 text-center">
            <p className="text-[14px] font-medium text-[#1F2329]">暂无可展示的画册卡片</p>
            <button
              type="button"
              onClick={onAddRecord}
              className="mt-4 inline-flex items-center gap-1.5 px-4 py-1.5 rounded-md bg-[#3370FF] text-white text-[13px] font-medium hover:bg-[#245BDB]"
            >
              <Plus className="w-3.5 h-3.5" />
              新建记录
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
            {records.map((record, index) => {
              const title = primaryField
                ? String(record.values[primaryField.id] || '无标题记录')
                : '无标题记录';
              const rawAttVal = coverField ? record.values[coverField.id] : undefined;
              const firstCover = isAttachmentList(rawAttVal) ? rawAttVal[0] : undefined;
              const grad = FALLBACK_GRADIENTS[index % FALLBACK_GRADIENTS.length];

              return (
                <button
                  key={record.id}
                  type="button"
                  onClick={() => onOpenDetail(record.id)}
                  className="group text-left bg-white rounded-xl border border-[#E4E6E9] hover:border-[#3370FF]/50 shadow-[0_1px_3px_rgba(31,35,41,0.04)] hover:shadow-[0_8px_20px_rgba(31,35,41,0.08)] overflow-hidden transition-all flex flex-col"
                >
                  {/* Cover Area */}
                  <div className="aspect-[4/3] w-full overflow-hidden border-b border-[#EBEDF0] bg-[#F2F3F5]">
                    {firstCover ? (
                      <div className="w-full h-full transition-transform duration-300 group-hover:scale-[1.03]">
                        <AttachmentThumb item={firstCover} size="cover" />
                      </div>
                    ) : (
                      <div
                        className={`w-full h-full bg-gradient-to-br ${grad} flex flex-col items-center justify-center p-4 text-[#646A73]`}
                      >
                        <FileText className="w-7 h-7 opacity-40 mb-1.5" />
                        <span className="text-[11.5px] opacity-65 truncate max-w-[80%]">
                          {title}
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Card Body */}
                  <div className="p-4 flex-1 flex flex-col gap-3">
                    <h4 className="text-[14px] font-semibold text-[#1F2329] leading-snug line-clamp-2 group-hover:text-[#3370FF] transition-colors">
                      {title}
                    </h4>

                    <div className="mt-auto space-y-2">
                      {metaFields.map((field) => {
                        const val = record.values[field.id];
                        if (isEmptyCell(val) && field.type !== 'progress') {
                          return null;
                        }
                        return (
                          <div
                            key={field.id}
                            className="flex items-center justify-between gap-2 text-[12px]"
                          >
                            <span className="text-[#8F959E] shrink-0">
                              {field.name}
                            </span>
                            <div className="min-w-0 max-w-[160px] flex justify-end">
                              <CellDisplay
                                field={field}
                                value={val}
                                members={members}
                                allTables={allTables}
                                compact
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </button>
              );
            })}

            {/* Add New Card Tile */}
            <button
              type="button"
              onClick={onAddRecord}
              className="min-h-[240px] rounded-xl border border-dashed border-[#C9CDD4] hover:border-[#3370FF] bg-white/50 hover:bg-[#EBF2FF]/30 flex flex-col items-center justify-center gap-2 text-[#646A73] hover:text-[#3370FF] transition-colors"
            >
              <Plus className="w-5 h-5" />
              <span className="text-[13px] font-medium">新增记录卡片</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
