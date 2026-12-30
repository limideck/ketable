import {
  AlignLeft,
  BarChart3,
  Calendar,
  CalendarDays,
  CalendarRange,
  CheckSquare,
  ChevronDownCircle,
  Columns3,
  FileText,
  GanttChart,
  Hash,
  LayoutGrid,
  Lightbulb,
  Link,
  Link2,
  ListChecks,
  ListOrdered,
  Mail,
  Paperclip,
  Phone,
  Clock,
  History,
  SearchCheck,
  Sigma,
  SlidersHorizontal,
  Sparkles,
  Star,
  Table2,
  Text,
  User,
  Users,
} from 'lucide-react';
import type { FieldType, ViewType, DataTable } from '../types';

export function FieldTypeIcon({
  type,
  className = 'w-3.5 h-3.5 text-[#8F959E] shrink-0',
}: {
  type: FieldType;
  className?: string;
}) {
  switch (type) {
    case 'text':
      return <AlignLeft className={className} />;
    case 'longText':
      return <Text className={className} />;
    case 'select':
      return <ChevronDownCircle className={className} />;
    case 'multiSelect':
      return <ListChecks className={className} />;
    case 'owner':
      return <User className={className} />;
    case 'date':
      return <Calendar className={className} />;
    case 'dateRange':
      return <CalendarRange className={className} />;
    case 'number':
      return <Hash className={className} />;
    case 'rating':
      return <Star className={className} />;
    case 'progress':
      return <SlidersHorizontal className={className} />;
    case 'checkbox':
      return <CheckSquare className={className} />;
    case 'url':
      return <Link2 className={className} />;
    case 'email':
      return <Mail className={className} />;
    case 'phone':
      return <Phone className={className} />;
    case 'attachment':
      return <Paperclip className={className} />;
    case 'relation':
      return <Link className={className} />;
    case 'lookup':
      return <SearchCheck className={className} />;
    case 'formula':
      return <Sigma className={className} />;
    case 'autoNumber':
      return <ListOrdered className={className} />;
    case 'createdAt':
      return <Clock className={className} />;
    case 'updatedAt':
      return <History className={className} />;
    case 'ai':
      return <Sparkles className={className} />;
  }
}

export function ViewTypeIcon({
  type,
  className = 'w-3.5 h-3.5 shrink-0',
}: {
  type: ViewType;
  className?: string;
}) {
  switch (type) {
    case 'grid':
      return <Table2 className={className} />;
    case 'kanban':
      return <Columns3 className={className} />;
    case 'gallery':
      return <LayoutGrid className={className} />;
    case 'gantt':
      return <GanttChart className={className} />;
    case 'calendar':
      return <CalendarDays className={className} />;
    case 'dashboard':
      return <BarChart3 className={className} />;
    case 'form':
      return <FileText className={className} />;
  }
}

export function TableIcon({
  icon,
  className = 'w-4 h-4 shrink-0',
}: {
  icon: DataTable['icon'];
  className?: string;
}) {
  switch (icon) {
    case 'tasks':
      return <Table2 className={className} />;
    case 'lightbulb':
      return <Lightbulb className={className} />;
    case 'users':
      return <Users className={className} />;
    default:
      return <Table2 className={className} />;
  }
}
