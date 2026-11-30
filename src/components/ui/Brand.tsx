import { Layers } from "lucide-react";
export default function Brand({
  subtitle = "Studio foto · Filantropi Grafi",
}: {
  subtitle?: string;
}) {
  return (
    <div className="brand">
      <span className="brand-mark">
        <Layers size={23} />
      </span>
      <div>
        <strong>
          Sortir<span> Studio</span>
        </strong>
        <small>{subtitle}</small>
      </div>
    </div>
  );
}
