import {
  Cloud,
  Server,
  Router,
  Network,
  Monitor,
  Laptop,
  Globe,
  ShieldCheck,
  BrickWallFire,
  Wifi,
  HardDrive,
  Cable,
  Smartphone,
  Container,
  Workflow,
  ServerCog,
  Mail,
  LockKeyhole,
  Database,
  DatabaseZap,
  KeyRound,
  KeySquare,
  Table2,
  TableProperties,
  FileJson,
  Archive,
  Users,
  type LucideIcon,
} from "lucide-react";
import { cloudIcons } from "./cloud";

export type SymbolDef = {
  id: string;
  name: string;
  category: "aws" | "azure" | "gcp" | "network" | "database";
  keywords: string;
  src?: string;
  icon?: LucideIcon;
};

const network: [string, string, LucideIcon, string][] = [
  ["server", "Server", Server, "host compute"],
  ["router", "Router", Router, "gateway"],
  ["switch", "Switch", Network, "ethernet lan"],
  ["firewall", "Firewall", BrickWallFire, "network security"],
  ["cloud", "Cloud", Cloud, "hosting"],
  ["internet", "Internet", Globe, "web www"],
  ["wireless", "Wi-Fi", Wifi, "wireless access point"],
  ["ethernet", "Ethernet", Cable, "cable wired"],
  ["desktop", "Desktop", Monitor, "client computer"],
  ["laptop", "Laptop", Laptop, "client notebook"],
  ["mobile", "Mobile", Smartphone, "phone client"],
  ["rack", "Server rack", ServerCog, "host datacenter"],
  ["container", "Container", Container, "docker"],
  ["workflow", "Workflow", Workflow, "pipeline automation"],
  ["gateway", "VPN", ShieldCheck, "secure tunnel"],
  ["auth", "Authentication", LockKeyhole, "identity login"],
  ["mail", "Mail server", Mail, "email smtp"],
  ["users", "Users", Users, "people clients"],
];
const database: typeof network = [
  ["database", "Database", Database, "db sql data"],
  ["cache", "Cache", DatabaseZap, "redis memory"],
  ["disk", "Disk", HardDrive, "volume drive storage"],
  ["table", "Table", Table2, "rows columns"],
  ["view", "View", TableProperties, "query"],
  ["primary-key", "Primary key", KeyRound, "pk index"],
  ["foreign-key", "Foreign key", KeySquare, "fk reference"],
  ["document-db", "Document", FileJson, "nosql json"],
  ["archive", "Archive", Archive, "backup"],
];
export const symbols: SymbolDef[] = [
  ...cloudIcons,
  ...network.map(([id, name, icon, keywords]) => ({
    id,
    name,
    icon,
    keywords,
    category: "network" as const,
  })),
  ...database.map(([id, name, icon, keywords]) => ({
    id,
    name,
    icon,
    keywords,
    category: "database" as const,
  })),
];
export const symbolById = new Map(symbols.map((s) => [s.id, s]));
