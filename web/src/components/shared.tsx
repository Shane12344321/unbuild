import { asset } from '../assets';
import { useEffect, useRef, type ReactNode, type ButtonHTMLAttributes } from 'react';
import { X } from 'lucide-react';
import { IDS, type PartId, type Direction } from '../engine/types';

export const images = Object.fromEntries(IDS.map((id) => [id, asset('parts/' + id + '.webp')])) as Record<
  PartId,
  string
>;
export const numberOf = (n: number) => String(n).padStart(2, '0');
export const code = (id: PartId) => 'P-' + numberOf(IDS.indexOf(id) + 1);
export const direction: Record<Direction, string> = {
  front: 'Front',
  rear: 'Rear',
  left: 'Left',
  right: 'Right',
  up: 'Top',
  down: 'Bottom',
};
export const verb: Record<Direction, string> = {
  front: 'Pull forward',
  rear: 'Slide back',
  left: 'Slide left',
  right: 'Slide right',
  up: 'Lift up',
  down: 'Slide down',
};
export function IconButton({
  label,
  children,
  className = '',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button type="button" title={label} aria-label={label} {...props} className={'iconbutton ' + className}>
      {children}
    </button>
  );
}
export function Modal({
  title,
  onClose,
  children,
  kind = '',
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  kind?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className={'modal ' + kind}
      aria-label={title}
      onCancel={onClose}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
    >
      <div className="modal-content">
        <div className="modal-header">
          <h2>{title}</h2>
          <IconButton label="Close" onClick={onClose}>
            <X size={19} />
          </IconButton>
        </div>
        {children}
      </div>
    </dialog>
  );
}
