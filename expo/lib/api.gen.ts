// lovable-skill: expo-backend-api@14. Generated from src/routes/api/public/ by `bun run gen:api`; do not edit.
import { api, setTokenProvider } from "./lovable-api";
import { getAccessToken } from "./api-auth";

export { ApiError } from "./lovable-api";

setTokenProvider(getAccessToken);

// An enum value in a response that this build was not generated with reaches screens as this literal.
export const UNKNOWN_ENUM_VALUE = "__unknown__";

interface EnumShape {
  enum?: unknown[];
  props?: Record<string, EnumShape>;
  items?: EnumShape;
  anyOf?: Record<string, EnumShape>;
}

function _knownEnums(value: unknown, shape: EnumShape): unknown {
  if (shape.enum) return shape.enum.includes(value) ? value : UNKNOWN_ENUM_VALUE;
  if (shape.anyOf) {
    const branch = shape.anyOf[value === null ? "null" : Array.isArray(value) ? "array" : typeof value];
    return branch ? _knownEnums(value, branch) : value;
  }
  if (Array.isArray(value)) {
    const items = shape.items;
    return items ? value.map((item) => _knownEnums(item, items)) : value;
  }
  if (value !== null && typeof value === "object" && shape.props) {
    const record = value as Record<string, unknown>;
    for (const [key, prop] of Object.entries(shape.props)) {
      if (Object.prototype.hasOwnProperty.call(record, key)) record[key] = _knownEnums(record[key], prop);
    }
  }
  return value;
}

export interface ActMobileOwnerReportInput {
  id: string;
  action: "email" | "skip" | "whatsapp";
}
export interface ActMobileOwnerReportOutput {
  done: boolean;
  message: string;
}
/** Trimite raportul pe e-mail, îl marchează trimis pe WhatsApp sau îl omite. */
export function actMobileOwnerReport(input: ActMobileOwnerReportInput): Promise<ActMobileOwnerReportOutput> {
  const { id, ...rest } = input;
  return api.post<ActMobileOwnerReportOutput>(`/api/public/mobile/owner-reports/${encodeURIComponent(String(id))}`, rest);
}

export interface ActMobilePlatformAgencyInput {
  id: string;
  action:
    | "approve"
    | "no_term"
    | "archive"
    | "unarchive"
    | "hide_public"
    | "show_public"
    | "ai_on"
    | "ai_off"
    | "demo_reset"
    | "credits"
    | "edit";
  confirmed?: boolean;
  credits?: number;
  values?: {
    [k: string]: string | undefined;
  };
}
export interface ActMobilePlatformAgencyOutput {
  done: boolean;
  message: string;
  warnings: string[];
  card: {
    id: string;
    name: string;
    marks: string[];
    team: {
      note: string;
      members: {
        id: string;
        name: string;
        role: string;
        state: {
          label: string;
          tone: string;
        };
      }[];
    };
    portals: {
      note: string;
      rows: {
        name: string;
        state: {
          label: string;
          tone: string;
        };
      }[];
    };
    activity: {
      label: string;
      when: string;
    }[];
    switches: {
      id: string;
      label: string;
      detail: string;
      on: boolean;
      ask: {
        question: string;
        warning: string | null;
        confirm: string;
        busy: string;
      } | null;
    }[];
    credits: {
      label: string;
      usage: string | null;
      value: number;
      max: number;
      save: string;
      busy: string;
    } | null;
    actions: {
      id: string;
      label: string;
      danger: boolean;
      ask: {
        question: string;
        warning: string | null;
        confirm: string;
        busy: string;
      } | null;
      refusal: string | null;
    }[];
    form: {
      title: string;
      note: string | null;
      sections: {
        title: string;
        fields: {
          key: string;
          label: string;
          value: string;
          hint: string | null;
          kind: string;
          max: number;
          choices: {
            value: string;
            label: string;
          }[];
        }[];
      }[];
      save: string;
      busy: string;
    } | null;
    deletion: {
      label: string;
      refusal: string | null;
    } | null;
    demo: {
      note: string;
      partnerId: string | null;
      partnerLabel: string | null;
    } | null;
    site: {
      label: string;
      note: string;
      url: string;
    }[];
  };
}
/** Aprobă, arhivează sau reactivează o agenție, o lasă fără termen, o ascunde din lista publică, pornește sau oprește funcțiile AI, schimbă creditele AI bonus, reface datele demo ori îi salvează datele, cu regulile și jurnalul de pe site. Acțiunile cu întrebare cer `confirmed`. Doar superadmin. */
export function actMobilePlatformAgency(input: ActMobilePlatformAgencyInput): Promise<ActMobilePlatformAgencyOutput> {
  const { id, ...rest } = input;
  return api.post<ActMobilePlatformAgencyOutput>(`/api/public/mobile/platform/agencies/${encodeURIComponent(String(id))}/card`, rest);
}

export interface ActMobilePlatformCommToolInput {
  tool:
    | "mail"
    | "mail-thread"
    | "outreach"
    | "outreach-list"
    | "outreach-recipient"
    | "outreach-preview"
    | "newsletter"
    | "newsletter-item"
    | "newsletter-section"
    | "newsletter-recipients"
    | "newsletter-preview"
    | "news"
    | "news-item"
    | "blog"
    | "blog-post"
    | "blog-preview";
  id?: string;
  filters?: {
    [k: string]: string | undefined;
  };
  action: string;
  target?: string;
  confirmed?: boolean;
  typed?: string;
  values?: {
    [k: string]: string | undefined;
  };
}
export interface ActMobilePlatformCommToolOutput {
  done: boolean;
  message: string;
  gone: boolean;
  view: {
    tool:
      | "mail"
      | "mail-thread"
      | "outreach"
      | "outreach-list"
      | "outreach-recipient"
      | "outreach-preview"
      | "newsletter"
      | "newsletter-item"
      | "newsletter-section"
      | "newsletter-recipients"
      | "newsletter-preview"
      | "news"
      | "news-item"
      | "blog"
      | "blog-post"
      | "blog-preview"
      | "__unknown__";
    id: string | null;
    agencyId: string | null;
    title: string;
    subtitle: string | null;
    logo: {
      uri: string | null;
      initials: string;
    } | null;
    badge: {
      label: string;
      tone: string;
    } | null;
    note: string | null;
    search: {
      label: string;
      placeholder: string;
    } | null;
    filters: {
      key: string;
      label: string;
      kind: string;
      value: string;
      choices: {
        value: string;
        label: string;
      }[];
    }[];
    add: {
      label: string;
      form: string;
    } | null;
    sections: {
      title: string;
      note: string | null;
      items: {
        kind: string;
        id: string;
        label: string;
        detail: string | null;
        value: string | null;
        on: boolean;
        danger: boolean;
        mono: boolean;
        ask: {
          question: string;
          warning: string | null;
          confirm: string;
          busy: string;
          typed: string | null;
        } | null;
        refusal: string | null;
        target: string | null;
        open: {
          tool:
            | "mail"
            | "mail-thread"
            | "outreach"
            | "outreach-list"
            | "outreach-recipient"
            | "outreach-preview"
            | "newsletter"
            | "newsletter-item"
            | "newsletter-section"
            | "newsletter-recipients"
            | "newsletter-preview"
            | "news"
            | "news-item"
            | "blog"
            | "blog-post"
            | "blog-preview"
            | "__unknown__";
          id: string | null;
          agencyId: string | null;
        } | null;
        form: string | null;
      }[];
    }[];
    rows: {
      id: string;
      title: string;
      logo: {
        uri: string | null;
        initials: string;
      } | null;
      badge: {
        label: string;
        tone: string;
      } | null;
      lines: string[];
      more: {
        label: string;
        value: string;
      }[];
      open: {
        tool:
          | "mail"
          | "mail-thread"
          | "outreach"
          | "outreach-list"
          | "outreach-recipient"
          | "outreach-preview"
          | "newsletter"
          | "newsletter-item"
          | "newsletter-section"
          | "newsletter-recipients"
          | "newsletter-preview"
          | "news"
          | "news-item"
          | "blog"
          | "blog-post"
          | "blog-preview"
          | "__unknown__";
        id: string | null;
        agencyId: string | null;
      } | null;
    }[];
    next: number | null;
    empty: {
      title: string;
      description: string;
    } | null;
    site: {
      label: string;
      note: string;
      url: string;
    }[];
    form: {
      id: string;
      title: string;
      note: string | null;
      sections: {
        title: string;
        fields: {
          key: string;
          label: string;
          value: string;
          hint: string | null;
          kind: string;
          max: number;
          choices: {
            value: string;
            label: string;
          }[];
          set: boolean | null;
          when: {
            key: string;
            value: string;
          } | null;
        }[];
      }[];
      image: {
        label: string;
        hint: string;
        current: string | null;
      } | null;
      save: string;
      busy: string;
      ask: {
        question: string;
        warning: string | null;
        confirm: string;
        busy: string;
        typed: string | null;
      } | null;
      ready: boolean;
    } | null;
    html: string | null;
  } | null;
  open: string | null;
  go: {
    tool:
      | "mail"
      | "mail-thread"
      | "outreach"
      | "outreach-list"
      | "outreach-recipient"
      | "outreach-preview"
      | "newsletter"
      | "newsletter-item"
      | "newsletter-section"
      | "newsletter-recipients"
      | "newsletter-preview"
      | "news"
      | "news-item"
      | "blog"
      | "blog-post"
      | "blog-preview"
      | "__unknown__";
    id: string | null;
    agencyId: string | null;
  } | null;
}
/** O acțiune dintr-un ecran al uneltelor de comunicare, cu regulile paginii de pe site: starea unei conversații din arhivă, mesajul și trimiterea unei campanii, ciorna, programarea și trimiterea unui newsletter, noutăți și articole. Acțiunile cu întrebare cer `confirmed`; o trimitere cere și numărul de destinatari confirmat (`target`) și pornește o singură dată. Doar superadmin. */
export function actMobilePlatformCommTool(input: ActMobilePlatformCommToolInput): Promise<ActMobilePlatformCommToolOutput> {
  return api.post<ActMobilePlatformCommToolOutput>(`/api/public/mobile/platform/comm-tools`, input).then((data) => _knownEnums(data, {"props":{"view":{"anyOf":{"object":{"props":{"tool":{"enum":["mail","mail-thread","outreach","outreach-list","outreach-recipient","outreach-preview","newsletter","newsletter-item","newsletter-section","newsletter-recipients","newsletter-preview","news","news-item","blog","blog-post","blog-preview"]},"sections":{"items":{"props":{"items":{"items":{"props":{"open":{"anyOf":{"object":{"props":{"tool":{"enum":["mail","mail-thread","outreach","outreach-list","outreach-recipient","outreach-preview","newsletter","newsletter-item","newsletter-section","newsletter-recipients","newsletter-preview","news","news-item","blog","blog-post","blog-preview"]}}}}}}}}}}},"rows":{"items":{"props":{"open":{"anyOf":{"object":{"props":{"tool":{"enum":["mail","mail-thread","outreach","outreach-list","outreach-recipient","outreach-preview","newsletter","newsletter-item","newsletter-section","newsletter-recipients","newsletter-preview","news","news-item","blog","blog-post","blog-preview"]}}}}}}}}}}}},"go":{"anyOf":{"object":{"props":{"tool":{"enum":["mail","mail-thread","outreach","outreach-list","outreach-recipient","outreach-preview","newsletter","newsletter-item","newsletter-section","newsletter-recipients","newsletter-preview","news","news-item","blog","blog-post","blog-preview"]}}}}}}}) as ActMobilePlatformCommToolOutput);
}

export interface ActMobilePlatformPortalToolInput {
  tool:
    | "agencies"
    | "agency"
    | "agency-portal"
    | "feed"
    | "feed-portal"
    | "api"
    | "api-portal"
    | "api-logs"
    | "settings"
    | "logs"
    | "immoflux";
  id?: string;
  agencyId?: string;
  filters?: {
    [k: string]: string | undefined;
  };
  action: string;
  target?: string;
  confirmed?: boolean;
  typed?: string;
  values?: {
    [k: string]: string | undefined;
  };
  logoPath?: string;
}
export interface ActMobilePlatformPortalToolOutput {
  done: boolean;
  message: string;
  gone: boolean;
  view: {
    tool:
      | "agencies"
      | "agency"
      | "agency-portal"
      | "feed"
      | "feed-portal"
      | "api"
      | "api-portal"
      | "api-logs"
      | "settings"
      | "logs"
      | "immoflux"
      | "__unknown__";
    id: string | null;
    agencyId: string | null;
    title: string;
    subtitle: string | null;
    logo: {
      uri: string | null;
      initials: string;
    } | null;
    badge: {
      label: string;
      tone: string;
    } | null;
    note: string | null;
    search: {
      label: string;
      placeholder: string;
    } | null;
    filters: {
      key: string;
      label: string;
      kind: string;
      value: string;
      choices: {
        value: string;
        label: string;
      }[];
    }[];
    add: {
      label: string;
      form: string;
    } | null;
    sections: {
      title: string;
      note: string | null;
      items: {
        kind: string;
        id: string;
        label: string;
        detail: string | null;
        value: string | null;
        on: boolean;
        danger: boolean;
        mono: boolean;
        ask: {
          question: string;
          warning: string | null;
          confirm: string;
          busy: string;
          typed: string | null;
        } | null;
        refusal: string | null;
        target: string | null;
        open: {
          tool:
            | "agencies"
            | "agency"
            | "agency-portal"
            | "feed"
            | "feed-portal"
            | "api"
            | "api-portal"
            | "api-logs"
            | "settings"
            | "logs"
            | "immoflux"
            | "__unknown__";
          id: string | null;
          agencyId: string | null;
        } | null;
        form: string | null;
      }[];
    }[];
    rows: {
      id: string;
      title: string;
      logo: {
        uri: string | null;
        initials: string;
      } | null;
      badge: {
        label: string;
        tone: string;
      } | null;
      lines: string[];
      more: {
        label: string;
        value: string;
      }[];
      open: {
        tool:
          | "agencies"
          | "agency"
          | "agency-portal"
          | "feed"
          | "feed-portal"
          | "api"
          | "api-portal"
          | "api-logs"
          | "settings"
          | "logs"
          | "immoflux"
          | "__unknown__";
        id: string | null;
        agencyId: string | null;
      } | null;
    }[];
    next: number | null;
    empty: {
      title: string;
      description: string;
    } | null;
    site: {
      label: string;
      note: string;
      url: string;
    }[];
    form: {
      id: string;
      title: string;
      note: string | null;
      sections: {
        title: string;
        fields: {
          key: string;
          label: string;
          value: string;
          hint: string | null;
          kind: string;
          max: number;
          choices: {
            value: string;
            label: string;
          }[];
          set: boolean | null;
          when: {
            key: string;
            value: string;
          } | null;
        }[];
      }[];
      image: {
        label: string;
        hint: string;
        current: string | null;
      } | null;
      save: string;
      busy: string;
    } | null;
  } | null;
  secret: {
    title: string;
    warning: string;
    note: string | null;
    value: string;
    extra: {
      label: string;
      value: string;
    }[];
    copy: string;
    copied: string;
    close: string;
  } | null;
}
/** O acțiune dintr-un ecran al uneltelor de portaluri, cu regulile și jurnalul paginii de pe site: activare, configurare, deconectare, chei, webhook, date demo, setări, adăugare, editare și ștergere de portal. Acțiunile cu întrebare cer `confirmed`; ștergerea cere și identificatorul scris. O cheie nouă vine o singură dată, în `secret`. Doar superadmin. */
export function actMobilePlatformPortalTool(input: ActMobilePlatformPortalToolInput): Promise<ActMobilePlatformPortalToolOutput> {
  return api.post<ActMobilePlatformPortalToolOutput>(`/api/public/mobile/platform/portal-tools`, input).then((data) => _knownEnums(data, {"props":{"view":{"anyOf":{"object":{"props":{"tool":{"enum":["agencies","agency","agency-portal","feed","feed-portal","api","api-portal","api-logs","settings","logs","immoflux"]},"sections":{"items":{"props":{"items":{"items":{"props":{"open":{"anyOf":{"object":{"props":{"tool":{"enum":["agencies","agency","agency-portal","feed","feed-portal","api","api-portal","api-logs","settings","logs","immoflux"]}}}}}}}}}}},"rows":{"items":{"props":{"open":{"anyOf":{"object":{"props":{"tool":{"enum":["agencies","agency","agency-portal","feed","feed-portal","api","api-portal","api-logs","settings","logs","immoflux"]}}}}}}}}}}}}}}) as ActMobilePlatformPortalToolOutput);
}

export interface ActMobilePlatformQaInput {
  action: "reset" | "purge";
  confirmed?: boolean;
  typed?: string;
}
export interface ActMobilePlatformQaOutput {
  done: boolean;
  message: string;
  note: string | null;
  qa: {
    agency: {
      name: string;
      marks: string[];
      lines: {
        label: string;
        value: string;
      }[];
    } | null;
    empty: {
      title: string;
      description: string;
    } | null;
    figures: {
      label: string;
      value: string;
    }[];
    accounts: {
      name: string;
      detail: string;
      role: string;
    }[];
    accountsNote: string;
    actions: {
      id: string;
      label: string;
      danger: boolean;
      ask: {
        question: string;
        warning: string | null;
        confirm: string;
        busy: string;
      } | null;
      refusal: string | null;
      typed: string | null;
    }[];
    site: {
      label: string;
      note: string;
      url: string;
    }[];
  };
}
/** Resetează datele demo ale agenției QA sau o șterge complet, cu jurnalul de pe site. Cere `confirmed`; ștergerea cere și cuvântul de confirmare. Nu întoarce parole. Doar superadmin. */
export function actMobilePlatformQa(input: ActMobilePlatformQaInput): Promise<ActMobilePlatformQaOutput> {
  return api.post<ActMobilePlatformQaOutput>(`/api/public/mobile/platform/qa`, input);
}

export interface ActMobilePlatformSystemToolInput {
  tool:
    | "ai"
    | "ai-agencies"
    | "ai-agency"
    | "ads"
    | "music"
    | "music-item"
    | "nomenclature"
    | "calculator"
    | "deletion-requests";
  id?: string;
  filters?: {
    [k: string]: string | undefined;
  };
  action: string;
  target?: string;
  confirmed?: boolean;
  typed?: string;
  values?: {
    [k: string]: string | undefined;
  };
}
export interface ActMobilePlatformSystemToolOutput {
  done: boolean;
  message: string;
  gone: boolean;
  view: {
    tool:
      | "ai"
      | "ai-agencies"
      | "ai-agency"
      | "ads"
      | "music"
      | "music-item"
      | "nomenclature"
      | "calculator"
      | "deletion-requests"
      | "__unknown__";
    id: string | null;
    agencyId: string | null;
    title: string;
    subtitle: string | null;
    logo: {
      uri: string | null;
      initials: string;
    } | null;
    badge: {
      label: string;
      tone: string;
    } | null;
    note: string | null;
    search: {
      label: string;
      placeholder: string;
    } | null;
    filters: {
      key: string;
      label: string;
      kind: string;
      value: string;
      choices: {
        value: string;
        label: string;
      }[];
    }[];
    add: {
      label: string;
      form: string;
    } | null;
    sections: {
      title: string;
      note: string | null;
      items: {
        kind: string;
        id: string;
        label: string;
        detail: string | null;
        value: string | null;
        on: boolean;
        danger: boolean;
        mono: boolean;
        ask: {
          question: string;
          warning: string | null;
          confirm: string;
          busy: string;
          typed: string | null;
        } | null;
        refusal: string | null;
        target: string | null;
        open: {
          tool:
            | "ai"
            | "ai-agencies"
            | "ai-agency"
            | "ads"
            | "music"
            | "music-item"
            | "nomenclature"
            | "calculator"
            | "deletion-requests"
            | "__unknown__";
          id: string | null;
          agencyId: string | null;
        } | null;
        form: string | null;
      }[];
    }[];
    rows: {
      id: string;
      title: string;
      logo: {
        uri: string | null;
        initials: string;
      } | null;
      badge: {
        label: string;
        tone: string;
      } | null;
      lines: string[];
      more: {
        label: string;
        value: string;
      }[];
      open: {
        tool:
          | "ai"
          | "ai-agencies"
          | "ai-agency"
          | "ads"
          | "music"
          | "music-item"
          | "nomenclature"
          | "calculator"
          | "deletion-requests"
          | "__unknown__";
        id: string | null;
        agencyId: string | null;
      } | null;
    }[];
    next: number | null;
    empty: {
      title: string;
      description: string;
    } | null;
    site: {
      label: string;
      note: string;
      url: string;
    }[];
    form: {
      id: string;
      title: string;
      note: string | null;
      sections: {
        title: string;
        fields: {
          key: string;
          label: string;
          value: string;
          hint: string | null;
          kind: string;
          max: number;
          choices: {
            value: string;
            label: string;
          }[];
          set: boolean | null;
          when: {
            key: string;
            value: string;
          } | null;
        }[];
      }[];
      image: {
        label: string;
        hint: string;
        current: string | null;
      } | null;
      save: string;
      busy: string;
      ask: {
        question: string;
        warning: string | null;
        confirm: string;
        busy: string;
        typed: string | null;
      } | null;
      ready: boolean;
    } | null;
    html: string | null;
  } | null;
  open: string | null;
  go: {
    tool:
      | "ai"
      | "ai-agencies"
      | "ai-agency"
      | "ads"
      | "music"
      | "music-item"
      | "nomenclature"
      | "calculator"
      | "deletion-requests"
      | "__unknown__";
    id: string | null;
    agencyId: string | null;
  } | null;
}
/** O acțiune dintr-un ecran al uneltelor de sistem, cu regulile paginii de pe site: modelele și furnizorul AI pentru text (actele de identitate și contractele rămân pe Gemini), creditele, funcțiile AI ale unei agenții, o piesă de muzică, nomenclatorul și sursele lui, tarifele calculatorului, anularea unei cereri de ștergere. Acțiunile cu întrebare cer `confirmed`. Doar superadmin. */
export function actMobilePlatformSystemTool(input: ActMobilePlatformSystemToolInput): Promise<ActMobilePlatformSystemToolOutput> {
  return api.post<ActMobilePlatformSystemToolOutput>(`/api/public/mobile/platform/system-tools`, input).then((data) => _knownEnums(data, {"props":{"view":{"anyOf":{"object":{"props":{"tool":{"enum":["ai","ai-agencies","ai-agency","ads","music","music-item","nomenclature","calculator","deletion-requests"]},"sections":{"items":{"props":{"items":{"items":{"props":{"open":{"anyOf":{"object":{"props":{"tool":{"enum":["ai","ai-agencies","ai-agency","ads","music","music-item","nomenclature","calculator","deletion-requests"]}}}}}}}}}}},"rows":{"items":{"props":{"open":{"anyOf":{"object":{"props":{"tool":{"enum":["ai","ai-agencies","ai-agency","ads","music","music-item","nomenclature","calculator","deletion-requests"]}}}}}}}}}}}},"go":{"anyOf":{"object":{"props":{"tool":{"enum":["ai","ai-agencies","ai-agency","ads","music","music-item","nomenclature","calculator","deletion-requests"]}}}}}}}) as ActMobilePlatformSystemToolOutput);
}

export interface ActMobilePlatformUserInput {
  id: string;
  action: "hide_profile" | "show_profile" | "access" | "reassign" | "edit";
  confirmed?: boolean;
  reason?: string;
  toUserId?: string;
  values?: {
    [k: string]: string | undefined;
  };
}
export interface ActMobilePlatformUserOutput {
  done: boolean;
  message: string;
  card: {
    user: {
      id: string;
      name: string;
      email: string | null;
      role: string;
      agency: string;
      lastSignIn: string;
      state: {
        label: string;
        tone: string;
      };
      toggle: {
        active: boolean;
        label: string;
        ask: {
          question: string;
          warning: string | null;
          confirm: string;
          busy: string;
        };
      } | null;
    };
    agencyId: string | null;
    sections: {
      title: string;
      lines: {
        label: string;
        value: string;
      }[];
    }[];
    figures: {
      label: string;
      value: string;
    }[];
    switches: {
      id: string;
      label: string;
      detail: string;
      on: boolean;
      ask: {
        question: string;
        warning: string | null;
        confirm: string;
        busy: string;
      } | null;
    }[];
    access: {
      note: string;
      state: string | null;
      request: {
        question: string;
        warning: string | null;
        confirm: string;
        busy: string;
        label: string;
        reasonLabel: string;
        reasonHint: string;
        reasonMin: number;
        reasonMax: number;
      } | null;
      site: {
        label: string;
        note: string;
        url: string;
      } | null;
    } | null;
    reassign: {
      label: string;
      note: string;
      empty: string;
      colleagues: {
        id: string;
        name: string;
        ask: {
          question: string;
          warning: string | null;
          confirm: string;
          busy: string;
        };
      }[];
    } | null;
    form: {
      title: string;
      note: string | null;
      sections: {
        title: string;
        fields: {
          key: string;
          label: string;
          value: string;
          hint: string | null;
          kind: string;
          max: number;
          choices: {
            value: string;
            label: string;
          }[];
        }[];
      }[];
      save: string;
      busy: string;
    } | null;
    deletion: {
      label: string;
      refusal: string | null;
    };
    site: {
      label: string;
      note: string;
      url: string;
    }[];
  };
}
/** Ascunde sau arată profilul public, cere acces temporar în cont (cu motiv, cu acordul utilizatorului), mută datele asignate către un coleg din aceeași agenție ori salvează datele contului, cu regulile și jurnalul de pe site. Cererea de acces și mutarea cer `confirmed`. Doar superadmin. */
export function actMobilePlatformUser(input: ActMobilePlatformUserInput): Promise<ActMobilePlatformUserOutput> {
  const { id, ...rest } = input;
  return api.post<ActMobilePlatformUserOutput>(`/api/public/mobile/platform/users/${encodeURIComponent(String(id))}/card`, rest);
}

export interface AddMobileLeadNoteInput {
  id: string;
  text: string;
}
export interface AddMobileLeadNoteOutput {
  id: string;
  text: string;
  at: string;
}
/** Adaugă o notiță la un lead pe care agentul îl vede. */
export function addMobileLeadNote(input: AddMobileLeadNoteInput): Promise<AddMobileLeadNoteOutput> {
  const { id, ...rest } = input;
  return api.post<AddMobileLeadNoteOutput>(`/api/public/mobile/leads/${encodeURIComponent(String(id))}/notes`, rest);
}

export interface AddMobileOwnerListingCommentInput {
  id: string;
  body: string;
}
export interface AddMobileOwnerListingCommentOutput {
  id: string;
  authorName: string;
  agencyName: string | null;
  body: string;
  createdAt: string;
}
/** Adaugă un comentariu la un anunț de la particulari; numele și agenția autorului vin din profilul lui. */
export function addMobileOwnerListingComment(input: AddMobileOwnerListingCommentInput): Promise<AddMobileOwnerListingCommentOutput> {
  const { id, ...rest } = input;
  return api.post<AddMobileOwnerListingCommentOutput>(`/api/public/mobile/owner-listings/${encodeURIComponent(String(id))}/comments`, rest);
}

export interface AddMobilePropertyDocumentInput {
  id: string;
  path: string;
  name: string;
}
export interface AddMobilePropertyDocumentOutput {
  documents: {
    id: string;
    name: string;
    detail: string;
  }[];
  emptyTitle: string;
  emptyNote: string;
}
/** Adaugă în listă documentul deja încărcat. */
export function addMobilePropertyDocument(input: AddMobilePropertyDocumentInput): Promise<AddMobilePropertyDocumentOutput> {
  const { id, ...rest } = input;
  return api.put<AddMobilePropertyDocumentOutput>(`/api/public/mobile/properties/${encodeURIComponent(String(id))}/documents`, rest);
}

export interface AddMobilePropertyPhotoInput {
  id: string;
  path: string;
  width: number;
  height: number;
}
export interface AddMobilePropertyPhotoOutput {
  photos: {
    id: string;
    url: string | null;
    cover: boolean;
  }[];
}
/** Adaugă în galerie poza deja încărcată; prima poză devine copertă. */
export function addMobilePropertyPhoto(input: AddMobilePropertyPhotoInput): Promise<AddMobilePropertyPhotoOutput> {
  const { id, ...rest } = input;
  return api.put<AddMobilePropertyPhotoOutput>(`/api/public/mobile/properties/${encodeURIComponent(String(id))}/photos`, rest);
}

export interface AllocateMobileDevelopmentUnitsInput {
  id: string;
  /**
   * @minItems 1
   * @maxItems 200
   */
  propertyIds: string[];
  confirm: boolean;
}
export interface AllocateMobileDevelopmentUnitsOutput {
  started: boolean;
  message: string;
}
/** Fără confirmare întoarce întrebarea; cu confirmare pornește alocarea anunțurilor alese, iar lucrul continuă pe server. */
export function allocateMobileDevelopmentUnits(input: AllocateMobileDevelopmentUnitsInput): Promise<AllocateMobileDevelopmentUnitsOutput> {
  const { id, ...rest } = input;
  return api.post<AllocateMobileDevelopmentUnitsOutput>(`/api/public/mobile/developments/${encodeURIComponent(String(id))}/allocate`, rest);
}

export interface AnalyzeMobileCallNoteInput {
  kind: "contact" | "lead";
  id: string;
  text: string;
}
export interface AnalyzeMobileCallNoteOutput {
  activity: string | null;
  followup: {
    excerpt: string;
    date: string | null;
  } | null;
  changes: {
    field: string;
    text: string;
    evidence: string;
    value: string | number | boolean | string[];
  }[];
}
/** Analizează notița unui apel, scrisă sau dictată de agent: activitatea, pasul următor și propunerile de cerere, fiecare cu fragmentul din notiță. Nu salvează nimic. */
export function analyzeMobileCallNote(input: AnalyzeMobileCallNoteInput): Promise<AnalyzeMobileCallNoteOutput> {
  return api.post<AnalyzeMobileCallNoteOutput>(`/api/public/mobile/call-note`, input);
}

export interface AnalyzeMobileLeadInput {
  id: string;
  source: "lead" | "note";
}
export interface AnalyzeMobileLeadOutput {
  insight: {
    id: string;
    analyzedAt: string | null;
    intent: string | null;
    score: number | null;
    scoreReason: string | null;
    draft: string | null;
    hasRequest: boolean;
    requestConfirmed: boolean;
    changes: {
      field: string;
      text: string;
      evidence: string;
    }[];
  } | null;
  hasNote: boolean;
  email: string | null;
}
/** Analizează ultimul mesaj al lead-ului sau nota lui, cu același motor ca pe site; nu trimite nimic clientului și nu schimbă lead-ul. */
export function analyzeMobileLead(input: AnalyzeMobileLeadInput): Promise<AnalyzeMobileLeadOutput> {
  const { id, ...rest } = input;
  return api.post<AnalyzeMobileLeadOutput>(`/api/public/mobile/leads/${encodeURIComponent(String(id))}/ai`, rest);
}

export interface ArchiveMobilePropertyInput {
  id: string;
}
export interface ArchiveMobilePropertyOutput {
  status: string;
  message: string;
}
/** Arhivează proprietatea; retragerile de pe portaluri rulează în fundal. */
export function archiveMobileProperty(input: ArchiveMobilePropertyInput): Promise<ArchiveMobilePropertyOutput> {
  const { id, ...rest } = input;
  return api.post<ArchiveMobilePropertyOutput>(`/api/public/mobile/properties/${encodeURIComponent(String(id))}/archive`, rest);
}

export interface CancelMobileContractInput {
  id: string;
}
export interface CancelMobileContractOutput {
  ok: boolean;
}
/** Anulează contractul și invalidează linkurile de semnare active; un contract semnat complet sau deja anulat este refuzat. */
export function cancelMobileContract(input: CancelMobileContractInput): Promise<CancelMobileContractOutput> {
  const { id, ...rest } = input;
  return api.post<CancelMobileContractOutput>(`/api/public/mobile/contracts/${encodeURIComponent(String(id))}/cancel`, rest);
}

export interface CancelMobilePortalScheduleInput {
  id: string;
  portalId: string;
}
export interface CancelMobilePortalScheduleOutput {
  done: boolean;
  message: string;
}
/** Anulează programarea publicării pe un portal. */
export function cancelMobilePortalSchedule(input: CancelMobilePortalScheduleInput): Promise<CancelMobilePortalScheduleOutput> {
  const { id, ...rest } = input;
  return api.delete<CancelMobilePortalScheduleOutput>(`/api/public/mobile/properties/${encodeURIComponent(String(id))}/portals/schedule` + "?input=" + encodeURIComponent(JSON.stringify(rest)));
}

export interface ChangeMobilePlatformAgencyInput {
  id: string;
  action: "plan" | "extend" | "block" | "unblock";
  plan?: string;
  term?: string;
}
export interface ChangeMobilePlatformAgencyOutput {
  done: boolean;
  message: string;
  agency: {
    id: string;
    name: string;
    state: {
      label: string;
      tone: string;
    };
    marks: string[];
    figures: {
      label: string;
      value: string;
    }[];
    contact: {
      name: string;
      phone: string | null;
      email: string | null;
    };
    sections: {
      title: string;
      lines: {
        label: string;
        value: string;
      }[];
    }[];
    note: string | null;
    plans: {
      value: string;
      label: string;
      detail: string;
      current: boolean;
      refusal: string | null;
      ask: {
        question: string;
        warning: string | null;
        confirm: string;
        busy: string;
      } | null;
    }[];
    terms: {
      value: string;
      label: string;
      ask: {
        question: string;
        warning: string | null;
        confirm: string;
        busy: string;
      };
    }[];
    block: {
      question: string;
      warning: string | null;
      confirm: string;
      busy: string;
    } | null;
    unblock: {
      question: string;
      warning: string | null;
      confirm: string;
      busy: string;
    } | null;
  };
}
/** Schimbă planul, prelungește abonamentul, blochează sau deblochează o agenție, cu regulile și jurnalul de pe site. O agenție aflată deja în starea cerută nu se schimbă. Doar superadmin. */
export function changeMobilePlatformAgency(input: ChangeMobilePlatformAgencyInput): Promise<ChangeMobilePlatformAgencyOutput> {
  const { id, ...rest } = input;
  return api.post<ChangeMobilePlatformAgencyOutput>(`/api/public/mobile/platform/agencies/${encodeURIComponent(String(id))}`, rest);
}

export interface CheckMobileContractDraftInput {
  kind: "rent_agreement" | "exclusive_representation" | "commission" | "loan_for_use" | "viewing";
  templateId: string;
  propertyId?: string;
  leadId?: string;
  secondLanguage?: string;
  requestId?: string;
  classic: {
    manualPropertyAddress: string;
    manualRooms: string;
    destination: string;
    durationMonths: string;
    startDate: string;
    rent: string;
    currency: string;
    deposit: string;
    includeInventory: boolean;
    /**
     * @maxItems 100
     */
    inventory: {
      name: string;
      quantity: number;
      condition: string;
      notes: string;
    }[];
    commission: string;
    negotiable: "DA" | "NU";
    exclusiveProperty: {
      locality: string;
      street: string;
      streetNumber: string;
      county: string;
      rooms: string;
      layout: string;
      floor: string;
      comfort: string;
      bathrooms: string;
      balconies: string;
      usableSurface: string;
      price: string;
      currency: string;
    };
  };
  c5: {
    locality: string;
    copies: string;
    clientCapacity: string;
    transactionType: string;
    commission: string;
    durationMonths: string;
    paymentMoment: string;
    protectionMonths: string;
    propertyAddress: string;
    landBook: string;
    cadastralNumber: string;
    usePurpose: string;
    loanIndefinite: boolean;
    loanMonths: string;
    startDate: string;
    viewingDate: string;
    /**
     * @maxItems 100
     */
    viewingPropertyIds: string[];
  };
  parties: {
    landlord?: {
      fullName: string;
      email: string;
      phone: string;
      address: string;
      cnp: string;
      idSeries: string;
      idNumber: string;
      idIssuer: string;
      idIssuedOn: string;
      birthDate: string;
      citizenship: string;
      docType?: "ci" | "cei" | "pasaport" | "permis_sedere" | "altul";
      addressSource?: "act" | "certificat_domiciliu" | "manual";
      contactId?: string;
      saveIdentity?: boolean;
      scanned?: boolean;
      /**
       * @maxItems 20
       */
      pending?: string[];
      needsAddress?: boolean;
      scannedAddress?: string;
    };
    tenant?: {
      fullName: string;
      email: string;
      phone: string;
      address: string;
      cnp: string;
      idSeries: string;
      idNumber: string;
      idIssuer: string;
      idIssuedOn: string;
      birthDate: string;
      citizenship: string;
      docType?: "ci" | "cei" | "pasaport" | "permis_sedere" | "altul";
      addressSource?: "act" | "certificat_domiciliu" | "manual";
      contactId?: string;
      saveIdentity?: boolean;
      scanned?: boolean;
      /**
       * @maxItems 20
       */
      pending?: string[];
      needsAddress?: boolean;
      scannedAddress?: string;
    };
    beneficiary?: {
      fullName: string;
      email: string;
      phone: string;
      address: string;
      cnp: string;
      idSeries: string;
      idNumber: string;
      idIssuer: string;
      idIssuedOn: string;
      birthDate: string;
      citizenship: string;
      docType?: "ci" | "cei" | "pasaport" | "permis_sedere" | "altul";
      addressSource?: "act" | "certificat_domiciliu" | "manual";
      contactId?: string;
      saveIdentity?: boolean;
      scanned?: boolean;
      /**
       * @maxItems 20
       */
      pending?: string[];
      needsAddress?: boolean;
      scannedAddress?: string;
    };
    client?: {
      fullName: string;
      email: string;
      phone: string;
      address: string;
      cnp: string;
      idSeries: string;
      idNumber: string;
      idIssuer: string;
      idIssuedOn: string;
      birthDate: string;
      citizenship: string;
      docType?: "ci" | "cei" | "pasaport" | "permis_sedere" | "altul";
      addressSource?: "act" | "certificat_domiciliu" | "manual";
      contactId?: string;
      saveIdentity?: boolean;
      scanned?: boolean;
      /**
       * @maxItems 20
       */
      pending?: string[];
      needsAddress?: boolean;
      scannedAddress?: string;
    };
    lender?: {
      fullName: string;
      email: string;
      phone: string;
      address: string;
      cnp: string;
      idSeries: string;
      idNumber: string;
      idIssuer: string;
      idIssuedOn: string;
      birthDate: string;
      citizenship: string;
      docType?: "ci" | "cei" | "pasaport" | "permis_sedere" | "altul";
      addressSource?: "act" | "certificat_domiciliu" | "manual";
      contactId?: string;
      saveIdentity?: boolean;
      scanned?: boolean;
      /**
       * @maxItems 20
       */
      pending?: string[];
      needsAddress?: boolean;
      scannedAddress?: string;
    };
    borrower?: {
      fullName: string;
      email: string;
      phone: string;
      address: string;
      cnp: string;
      idSeries: string;
      idNumber: string;
      idIssuer: string;
      idIssuedOn: string;
      birthDate: string;
      citizenship: string;
      docType?: "ci" | "cei" | "pasaport" | "permis_sedere" | "altul";
      addressSource?: "act" | "certificat_domiciliu" | "manual";
      contactId?: string;
      saveIdentity?: boolean;
      scanned?: boolean;
      /**
       * @maxItems 20
       */
      pending?: string[];
      needsAddress?: boolean;
      scannedAddress?: string;
    };
  };
  second?: {
    landlord?: {
      fullName: string;
      email: string;
      phone: string;
      address: string;
      cnp: string;
      idSeries: string;
      idNumber: string;
      idIssuer: string;
      idIssuedOn: string;
      birthDate: string;
      citizenship: string;
      docType?: "ci" | "cei" | "pasaport" | "permis_sedere" | "altul";
      addressSource?: "act" | "certificat_domiciliu" | "manual";
      contactId?: string;
      saveIdentity?: boolean;
      scanned?: boolean;
      /**
       * @maxItems 20
       */
      pending?: string[];
      needsAddress?: boolean;
      scannedAddress?: string;
    };
    tenant?: {
      fullName: string;
      email: string;
      phone: string;
      address: string;
      cnp: string;
      idSeries: string;
      idNumber: string;
      idIssuer: string;
      idIssuedOn: string;
      birthDate: string;
      citizenship: string;
      docType?: "ci" | "cei" | "pasaport" | "permis_sedere" | "altul";
      addressSource?: "act" | "certificat_domiciliu" | "manual";
      contactId?: string;
      saveIdentity?: boolean;
      scanned?: boolean;
      /**
       * @maxItems 20
       */
      pending?: string[];
      needsAddress?: boolean;
      scannedAddress?: string;
    };
    beneficiary?: {
      fullName: string;
      email: string;
      phone: string;
      address: string;
      cnp: string;
      idSeries: string;
      idNumber: string;
      idIssuer: string;
      idIssuedOn: string;
      birthDate: string;
      citizenship: string;
      docType?: "ci" | "cei" | "pasaport" | "permis_sedere" | "altul";
      addressSource?: "act" | "certificat_domiciliu" | "manual";
      contactId?: string;
      saveIdentity?: boolean;
      scanned?: boolean;
      /**
       * @maxItems 20
       */
      pending?: string[];
      needsAddress?: boolean;
      scannedAddress?: string;
    };
    client?: {
      fullName: string;
      email: string;
      phone: string;
      address: string;
      cnp: string;
      idSeries: string;
      idNumber: string;
      idIssuer: string;
      idIssuedOn: string;
      birthDate: string;
      citizenship: string;
      docType?: "ci" | "cei" | "pasaport" | "permis_sedere" | "altul";
      addressSource?: "act" | "certificat_domiciliu" | "manual";
      contactId?: string;
      saveIdentity?: boolean;
      scanned?: boolean;
      /**
       * @maxItems 20
       */
      pending?: string[];
      needsAddress?: boolean;
      scannedAddress?: string;
    };
    lender?: {
      fullName: string;
      email: string;
      phone: string;
      address: string;
      cnp: string;
      idSeries: string;
      idNumber: string;
      idIssuer: string;
      idIssuedOn: string;
      birthDate: string;
      citizenship: string;
      docType?: "ci" | "cei" | "pasaport" | "permis_sedere" | "altul";
      addressSource?: "act" | "certificat_domiciliu" | "manual";
      contactId?: string;
      saveIdentity?: boolean;
      scanned?: boolean;
      /**
       * @maxItems 20
       */
      pending?: string[];
      needsAddress?: boolean;
      scannedAddress?: string;
    };
    borrower?: {
      fullName: string;
      email: string;
      phone: string;
      address: string;
      cnp: string;
      idSeries: string;
      idNumber: string;
      idIssuer: string;
      idIssuedOn: string;
      birthDate: string;
      citizenship: string;
      docType?: "ci" | "cei" | "pasaport" | "permis_sedere" | "altul";
      addressSource?: "act" | "certificat_domiciliu" | "manual";
      contactId?: string;
      saveIdentity?: boolean;
      scanned?: boolean;
      /**
       * @maxItems 20
       */
      pending?: string[];
      needsAddress?: boolean;
      scannedAddress?: string;
    };
  };
}
export interface CheckMobileContractDraftOutput {
  problems: string[];
  notes: string[];
}
/** Verificarea finală a unui contract nou: aceleași verificări ca la creare, fără să se creeze nimic. */
export function checkMobileContractDraft(input: CheckMobileContractDraftInput): Promise<CheckMobileContractDraftOutput> {
  return api.post<CheckMobileContractDraftOutput>(`/api/public/mobile/contract-form/check`, input);
}

export interface CheckMobileReservationInput {
  templateId: string;
  propertyId?: string;
  leadId?: string;
  secondLanguage?: string;
  requestId?: string;
  form: {
    stage: string;
    completionDate: string;
    address: string;
    apartment: string;
    staircase: string;
    floor: string;
    rooms: string;
    landBook: string;
    landBookNumber: string;
    cadastralNumber: string;
    uat: string;
    parking: string;
    parkingNumber: string;
    landShare: string;
    roadShare: string;
    roadShareValue: string;
    roadCadastralNumber: string;
    priceEur: string;
    vat: string;
    vatRate: string;
    payment: string;
    creditEur: string;
    reservationEur: string;
    reservationMethod: string;
    omitBankAccount?: string;
    notary: string;
    deedDate: string;
    buyerCommission: string;
    locality: string;
  };
  buyer: {
    fullName: string;
    email: string;
    phone: string;
    address: string;
    cnp: string;
    idSeries: string;
    idNumber: string;
    idIssuer: string;
    idIssuedOn: string;
    birthDate: string;
    citizenship: string;
    docType?: "ci" | "cei" | "pasaport" | "permis_sedere" | "altul";
    addressSource?: "act" | "certificat_domiciliu" | "manual";
    contactId?: string;
    saveIdentity?: boolean;
    scanned?: boolean;
    /**
     * @maxItems 20
     */
    pending?: string[];
    needsAddress?: boolean;
    scannedAddress?: string;
  };
  buyer2?: {
    fullName: string;
    email: string;
    phone: string;
    address: string;
    cnp: string;
    idSeries: string;
    idNumber: string;
    idIssuer: string;
    idIssuedOn: string;
    birthDate: string;
    citizenship: string;
    docType?: "ci" | "cei" | "pasaport" | "permis_sedere" | "altul";
    addressSource?: "act" | "certificat_domiciliu" | "manual";
    contactId?: string;
    saveIdentity?: boolean;
    scanned?: boolean;
    /**
     * @maxItems 20
     */
    pending?: string[];
    needsAddress?: boolean;
    scannedAddress?: string;
  };
}
export interface CheckMobileReservationOutput {
  text: string[];
  errors: {
    field: string;
    message: string;
    always: boolean;
  }[];
  notices: {
    field: string;
    tone: string;
    title: string | null;
    text: string;
    action: {
      label: string;
      url: string;
    } | null;
  }[];
  rateLine: string | null;
  docTypes: {
    value: string;
    printed: string;
  }[];
  problems: string[];
  notes: string[];
  canCreate: boolean;
}
/** Previzualizarea și verificarea unui contract de rezervare: textul generat cu funcția de pe site, mesajele pe câmp, echivalentul în lei la cursul BNR și atenționările. Nu creează nimic. */
export function checkMobileReservation(input: CheckMobileReservationInput): Promise<CheckMobileReservationOutput> {
  return api.post<CheckMobileReservationOutput>(`/api/public/mobile/reservation-form/check`, input);
}

export interface CheckMobileSignInOutput {
  allowed: boolean;
  message: string | null;
}
/** După autentificarea cu Google: contul are o agenție activă în Habitoo? Nu creează și nu schimbă nimic. */
export function checkMobileSignIn(): Promise<CheckMobileSignInOutput> {
  return api.get<CheckMobileSignInOutput>(`/api/public/mobile/sign-in-check`);
}

export interface CloneMobilePropertyInput {
  id: string;
}
export interface CloneMobilePropertyOutput {
  id: string;
  reference: string | null;
  message: string;
}
/** Clonează anunțul, cu pozele, documentele și textele lui; fără publicări pe portaluri. */
export function cloneMobileProperty(input: CloneMobilePropertyInput): Promise<CloneMobilePropertyOutput> {
  const { id, ...rest } = input;
  return api.post<CloneMobilePropertyOutput>(`/api/public/mobile/properties/${encodeURIComponent(String(id))}/clone`, rest);
}

export interface ConfirmMobileCallRequestInput {
  kind: "contact" | "lead";
  id: string;
  requestId: string | null;
  text: string;
  values: {
    [k: string]: string | number | boolean | string[] | undefined;
  };
  /**
   * @minItems 1
   * @maxItems 20
   */
  fields: string[];
}
export interface ConfirmMobileCallRequestOutput {
  id: string;
}
/** Salvează în cerere doar propunerile bifate de agent, fiecare reverificată pe textul notiței. Fără bife nu se scrie nimic. */
export function confirmMobileCallRequest(input: ConfirmMobileCallRequestInput): Promise<ConfirmMobileCallRequestOutput> {
  return api.post<ConfirmMobileCallRequestOutput>(`/api/public/mobile/call-note/request`, input);
}

export interface ConfirmMobileLeadRequestInput {
  id: string;
  insightId: string;
  /**
   * @minItems 1
   * @maxItems 20
   */
  fields: string[];
}
export interface ConfirmMobileLeadRequestOutput {
  insight: {
    id: string;
    analyzedAt: string | null;
    intent: string | null;
    score: number | null;
    scoreReason: string | null;
    draft: string | null;
    hasRequest: boolean;
    requestConfirmed: boolean;
    changes: {
      field: string;
      text: string;
      evidence: string;
    }[];
  } | null;
  hasNote: boolean;
  email: string | null;
}
/** Salvează în cererea lead-ului propunerile bifate de agent din ultima analiză; valorile vin doar din analiza stocată. */
export function confirmMobileLeadRequest(input: ConfirmMobileLeadRequestInput): Promise<ConfirmMobileLeadRequestOutput> {
  const { id, ...rest } = input;
  return api.post<ConfirmMobileLeadRequestOutput>(`/api/public/mobile/leads/${encodeURIComponent(String(id))}/ai/request`, rest);
}

export interface CorrectMobileListingTextInput {
  field: "title" | "description";
  text: string;
}
export interface CorrectMobileListingTextOutput {
  text: string;
  note: string | null;
}
/** Corectează forma unui titlu sau a unei descrieri (diacritice, punctuație), fără să schimbe faptele; întoarce doar propunerea. */
export function correctMobileListingText(input: CorrectMobileListingTextInput): Promise<CorrectMobileListingTextOutput> {
  return api.post<CorrectMobileListingTextOutput>(`/api/public/mobile/ai`, input);
}

export interface CreateMobileAcpInput {
  propertyId: string;
  title?: string;
  sources?: {
    [k: string]: boolean | undefined;
  };
}
export interface CreateMobileAcpOutput {
  id: string;
  message: string;
}
/** Creează analiza pentru o proprietate din portofoliu și rulează imediat motorul site-ului; o apăsare repetată primește aceeași analiză. */
export function createMobileAcp(input: CreateMobileAcpInput): Promise<CreateMobileAcpOutput> {
  return api.post<CreateMobileAcpOutput>(`/api/public/mobile/acp`, input);
}

export interface CreateMobileAcpVersionInput {
  id: string;
}
export interface CreateMobileAcpVersionOutput {
  id: string;
  ok: boolean;
  message: string;
}
/** „Recalculează cu date actuale”: o versiune nouă a analizei; cea veche rămâne neschimbată. */
export function createMobileAcpVersion(input: CreateMobileAcpVersionInput): Promise<CreateMobileAcpVersionOutput> {
  const { id, ...rest } = input;
  return api.post<CreateMobileAcpVersionOutput>(`/api/public/mobile/acp/${encodeURIComponent(String(id))}/versions`, rest);
}

export interface CreateMobileActivityInput {
  kind: "call" | "meeting" | "viewing" | "task" | "email" | "followup" | "note";
  title: string;
  description?: string;
  at: string;
  durationMinutes?: number;
  status?: "planned" | "done" | "cancelled";
  assignedTo?: string | null;
  propertyId?: string | null;
  leadId?: string | null;
  contactId?: string | null;
  requestId?: string | null;
}
export interface CreateMobileActivityOutput {
  id: string;
  kind: "call" | "meeting" | "viewing" | "task" | "email" | "followup" | "note" | "__unknown__";
  title: string;
  description: string;
  at: string;
  durationMinutes: number;
  status: "planned" | "done" | "cancelled" | "__unknown__";
  assignedTo: {
    id: string;
    name: string;
  } | null;
  property: {
    id: string;
    title: string;
  } | null;
  lead: {
    id: string;
    name: string;
    phone: string | null;
  } | null;
  contact: {
    id: string;
    name: string;
    phone: string | null;
  } | null;
  request: {
    id: string;
    title: string;
  } | null;
}
/** Adaugă o activitate (apel, întâlnire, vizionare, task…), implicit pentru agentul care o creează. */
export function createMobileActivity(input: CreateMobileActivityInput): Promise<CreateMobileActivityOutput> {
  return api.post<CreateMobileActivityOutput>(`/api/public/mobile/activities`, input).then((data) => _knownEnums(data, {"props":{"kind":{"enum":["call","meeting","viewing","task","email","followup","note"]},"status":{"enum":["planned","done","cancelled"]}}}) as CreateMobileActivityOutput);
}

export interface CreateMobileCollaborationProposalInput {
  offerId: string;
  kind: "contact" | "lead";
  clientId: string;
  message?: string;
}
export interface CreateMobileCollaborationProposalOutput {
  id: string;
}
/** Propune un client al agentului pe o ofertă parteneră; agenția sursă vede doar numele clientului. */
export function createMobileCollaborationProposal(input: CreateMobileCollaborationProposalInput): Promise<CreateMobileCollaborationProposalOutput> {
  return api.post<CreateMobileCollaborationProposalOutput>(`/api/public/mobile/collaboration/proposals`, input);
}

export interface CreateMobileCollaboratorLinkInput {
  id: string;
}
export interface CreateMobileCollaboratorLinkOutput {
  code: string;
  link: string;
  message: string;
}
/** Generează linkul neutru al ofertei pentru colaboratori. */
export function createMobileCollaboratorLink(input: CreateMobileCollaboratorLinkInput): Promise<CreateMobileCollaboratorLinkOutput> {
  const { id, ...rest } = input;
  return api.post<CreateMobileCollaboratorLinkOutput>(`/api/public/mobile/properties/${encodeURIComponent(String(id))}/collaborator-link`, rest);
}

export interface CreateMobileContactInput {
  firstName: string;
  lastName?: string;
  type?: "owner" | "buyer" | "tenant" | "investor" | "agent" | "partner" | "developer" | "company";
  phone?: string;
  email?: string;
  company?: string;
  source?: string;
  notes?: string;
  consent?: boolean;
  consentMethod?: "verbal" | "scris" | "email" | "formular pe site";
}
export interface CreateMobileContactOutput {
  id: string;
  name: string;
  type: "owner" | "buyer" | "tenant" | "investor" | "agent" | "partner" | "developer" | "company" | "__unknown__";
  phone: string | null;
  email: string | null;
  company: string | null;
  consent: boolean;
  firstName: string;
  lastName: string;
  source: string | null;
  notes: string;
  consentMethod: string | null;
  consentAt: string | null;
  createdAt: string;
  requests: {
    id: string;
    title: string;
    kind: "buy" | "rent" | "invest" | "__unknown__";
    propertyType: string | null;
    budgetMin: number | null;
    budgetMax: number | null;
    currency: string;
    cities: string[];
    areas: string[];
    roomsMin: number | null;
    roomsMax: number | null;
    status: string;
    priority: string;
    contact: {
      id: string;
      name: string;
      phone: string | null;
    } | null;
    createdAt: string;
  }[];
}
/** Adaugă un contact asignat agentului care îl creează. */
export function createMobileContact(input: CreateMobileContactInput): Promise<CreateMobileContactOutput> {
  return api.post<CreateMobileContactOutput>(`/api/public/mobile/contacts`, input).then((data) => _knownEnums(data, {"props":{"type":{"enum":["owner","buyer","tenant","investor","agent","partner","developer","company"]},"requests":{"items":{"props":{"kind":{"enum":["buy","rent","invest"]}}}}}}) as CreateMobileContactOutput);
}

export interface CreateMobileContractInput {
  kind: "rent_agreement" | "exclusive_representation" | "commission" | "loan_for_use" | "viewing";
  templateId: string;
  propertyId?: string;
  leadId?: string;
  secondLanguage?: string;
  requestId?: string;
  classic: {
    manualPropertyAddress: string;
    manualRooms: string;
    destination: string;
    durationMonths: string;
    startDate: string;
    rent: string;
    currency: string;
    deposit: string;
    includeInventory: boolean;
    /**
     * @maxItems 100
     */
    inventory: {
      name: string;
      quantity: number;
      condition: string;
      notes: string;
    }[];
    commission: string;
    negotiable: "DA" | "NU";
    exclusiveProperty: {
      locality: string;
      street: string;
      streetNumber: string;
      county: string;
      rooms: string;
      layout: string;
      floor: string;
      comfort: string;
      bathrooms: string;
      balconies: string;
      usableSurface: string;
      price: string;
      currency: string;
    };
  };
  c5: {
    locality: string;
    copies: string;
    clientCapacity: string;
    transactionType: string;
    commission: string;
    durationMonths: string;
    paymentMoment: string;
    protectionMonths: string;
    propertyAddress: string;
    landBook: string;
    cadastralNumber: string;
    usePurpose: string;
    loanIndefinite: boolean;
    loanMonths: string;
    startDate: string;
    viewingDate: string;
    /**
     * @maxItems 100
     */
    viewingPropertyIds: string[];
  };
  parties: {
    landlord?: {
      fullName: string;
      email: string;
      phone: string;
      address: string;
      cnp: string;
      idSeries: string;
      idNumber: string;
      idIssuer: string;
      idIssuedOn: string;
      birthDate: string;
      citizenship: string;
      docType?: "ci" | "cei" | "pasaport" | "permis_sedere" | "altul";
      addressSource?: "act" | "certificat_domiciliu" | "manual";
      contactId?: string;
      saveIdentity?: boolean;
      scanned?: boolean;
      /**
       * @maxItems 20
       */
      pending?: string[];
      needsAddress?: boolean;
      scannedAddress?: string;
    };
    tenant?: {
      fullName: string;
      email: string;
      phone: string;
      address: string;
      cnp: string;
      idSeries: string;
      idNumber: string;
      idIssuer: string;
      idIssuedOn: string;
      birthDate: string;
      citizenship: string;
      docType?: "ci" | "cei" | "pasaport" | "permis_sedere" | "altul";
      addressSource?: "act" | "certificat_domiciliu" | "manual";
      contactId?: string;
      saveIdentity?: boolean;
      scanned?: boolean;
      /**
       * @maxItems 20
       */
      pending?: string[];
      needsAddress?: boolean;
      scannedAddress?: string;
    };
    beneficiary?: {
      fullName: string;
      email: string;
      phone: string;
      address: string;
      cnp: string;
      idSeries: string;
      idNumber: string;
      idIssuer: string;
      idIssuedOn: string;
      birthDate: string;
      citizenship: string;
      docType?: "ci" | "cei" | "pasaport" | "permis_sedere" | "altul";
      addressSource?: "act" | "certificat_domiciliu" | "manual";
      contactId?: string;
      saveIdentity?: boolean;
      scanned?: boolean;
      /**
       * @maxItems 20
       */
      pending?: string[];
      needsAddress?: boolean;
      scannedAddress?: string;
    };
    client?: {
      fullName: string;
      email: string;
      phone: string;
      address: string;
      cnp: string;
      idSeries: string;
      idNumber: string;
      idIssuer: string;
      idIssuedOn: string;
      birthDate: string;
      citizenship: string;
      docType?: "ci" | "cei" | "pasaport" | "permis_sedere" | "altul";
      addressSource?: "act" | "certificat_domiciliu" | "manual";
      contactId?: string;
      saveIdentity?: boolean;
      scanned?: boolean;
      /**
       * @maxItems 20
       */
      pending?: string[];
      needsAddress?: boolean;
      scannedAddress?: string;
    };
    lender?: {
      fullName: string;
      email: string;
      phone: string;
      address: string;
      cnp: string;
      idSeries: string;
      idNumber: string;
      idIssuer: string;
      idIssuedOn: string;
      birthDate: string;
      citizenship: string;
      docType?: "ci" | "cei" | "pasaport" | "permis_sedere" | "altul";
      addressSource?: "act" | "certificat_domiciliu" | "manual";
      contactId?: string;
      saveIdentity?: boolean;
      scanned?: boolean;
      /**
       * @maxItems 20
       */
      pending?: string[];
      needsAddress?: boolean;
      scannedAddress?: string;
    };
    borrower?: {
      fullName: string;
      email: string;
      phone: string;
      address: string;
      cnp: string;
      idSeries: string;
      idNumber: string;
      idIssuer: string;
      idIssuedOn: string;
      birthDate: string;
      citizenship: string;
      docType?: "ci" | "cei" | "pasaport" | "permis_sedere" | "altul";
      addressSource?: "act" | "certificat_domiciliu" | "manual";
      contactId?: string;
      saveIdentity?: boolean;
      scanned?: boolean;
      /**
       * @maxItems 20
       */
      pending?: string[];
      needsAddress?: boolean;
      scannedAddress?: string;
    };
  };
  second?: {
    landlord?: {
      fullName: string;
      email: string;
      phone: string;
      address: string;
      cnp: string;
      idSeries: string;
      idNumber: string;
      idIssuer: string;
      idIssuedOn: string;
      birthDate: string;
      citizenship: string;
      docType?: "ci" | "cei" | "pasaport" | "permis_sedere" | "altul";
      addressSource?: "act" | "certificat_domiciliu" | "manual";
      contactId?: string;
      saveIdentity?: boolean;
      scanned?: boolean;
      /**
       * @maxItems 20
       */
      pending?: string[];
      needsAddress?: boolean;
      scannedAddress?: string;
    };
    tenant?: {
      fullName: string;
      email: string;
      phone: string;
      address: string;
      cnp: string;
      idSeries: string;
      idNumber: string;
      idIssuer: string;
      idIssuedOn: string;
      birthDate: string;
      citizenship: string;
      docType?: "ci" | "cei" | "pasaport" | "permis_sedere" | "altul";
      addressSource?: "act" | "certificat_domiciliu" | "manual";
      contactId?: string;
      saveIdentity?: boolean;
      scanned?: boolean;
      /**
       * @maxItems 20
       */
      pending?: string[];
      needsAddress?: boolean;
      scannedAddress?: string;
    };
    beneficiary?: {
      fullName: string;
      email: string;
      phone: string;
      address: string;
      cnp: string;
      idSeries: string;
      idNumber: string;
      idIssuer: string;
      idIssuedOn: string;
      birthDate: string;
      citizenship: string;
      docType?: "ci" | "cei" | "pasaport" | "permis_sedere" | "altul";
      addressSource?: "act" | "certificat_domiciliu" | "manual";
      contactId?: string;
      saveIdentity?: boolean;
      scanned?: boolean;
      /**
       * @maxItems 20
       */
      pending?: string[];
      needsAddress?: boolean;
      scannedAddress?: string;
    };
    client?: {
      fullName: string;
      email: string;
      phone: string;
      address: string;
      cnp: string;
      idSeries: string;
      idNumber: string;
      idIssuer: string;
      idIssuedOn: string;
      birthDate: string;
      citizenship: string;
      docType?: "ci" | "cei" | "pasaport" | "permis_sedere" | "altul";
      addressSource?: "act" | "certificat_domiciliu" | "manual";
      contactId?: string;
      saveIdentity?: boolean;
      scanned?: boolean;
      /**
       * @maxItems 20
       */
      pending?: string[];
      needsAddress?: boolean;
      scannedAddress?: string;
    };
    lender?: {
      fullName: string;
      email: string;
      phone: string;
      address: string;
      cnp: string;
      idSeries: string;
      idNumber: string;
      idIssuer: string;
      idIssuedOn: string;
      birthDate: string;
      citizenship: string;
      docType?: "ci" | "cei" | "pasaport" | "permis_sedere" | "altul";
      addressSource?: "act" | "certificat_domiciliu" | "manual";
      contactId?: string;
      saveIdentity?: boolean;
      scanned?: boolean;
      /**
       * @maxItems 20
       */
      pending?: string[];
      needsAddress?: boolean;
      scannedAddress?: string;
    };
    borrower?: {
      fullName: string;
      email: string;
      phone: string;
      address: string;
      cnp: string;
      idSeries: string;
      idNumber: string;
      idIssuer: string;
      idIssuedOn: string;
      birthDate: string;
      citizenship: string;
      docType?: "ci" | "cei" | "pasaport" | "permis_sedere" | "altul";
      addressSource?: "act" | "certificat_domiciliu" | "manual";
      contactId?: string;
      saveIdentity?: boolean;
      scanned?: boolean;
      /**
       * @maxItems 20
       */
      pending?: string[];
      needsAddress?: boolean;
      scannedAddress?: string;
    };
  };
}
export interface CreateMobileContractOutput {
  id: string;
  warning: string | null;
}
/** Creează contractul cu funcția de pe site. Cu a doua limbă, traducerea se face înainte de salvare; aceeași cerere retrimisă întoarce același contract. */
export function createMobileContract(input: CreateMobileContractInput): Promise<CreateMobileContractOutput> {
  return api.post<CreateMobileContractOutput>(`/api/public/mobile/contract-form/create`, input);
}

export interface CreateMobileLeadInput {
  name: string;
  phone?: string;
  wants?: string;
}
export interface CreateMobileLeadOutput {
  id: string;
  name: string;
  phone: string | null;
  wants: string;
  source: string;
  stage:
    | "new"
    | "contacted"
    | "qualified"
    | "viewing"
    | "offer"
    | "negotiation"
    | "transaction"
    | "won"
    | "lost"
    | "__unknown__";
  createdAt: string;
  propertyId: string | null;
  propertyTitle: string | null;
}
/** Adaugă un lead asignat agentului care îl creează. */
export function createMobileLead(input: CreateMobileLeadInput): Promise<CreateMobileLeadOutput> {
  return api.post<CreateMobileLeadOutput>(`/api/public/mobile/leads`, input).then((data) => _knownEnums(data, {"props":{"stage":{"enum":["new","contacted","qualified","viewing","offer","negotiation","transaction","won","lost"]}}}) as CreateMobileLeadOutput);
}

export interface CreateMobileMatchLeadInput {
  requestId: string;
  propertyId: string;
}
export interface CreateMobileMatchLeadOutput {
  id: string;
  name: string;
  phone: string | null;
  wants: string;
  source: string;
  stage:
    | "new"
    | "contacted"
    | "qualified"
    | "viewing"
    | "offer"
    | "negotiation"
    | "transaction"
    | "won"
    | "lost"
    | "__unknown__";
  createdAt: string;
  propertyId: string | null;
  propertyTitle: string | null;
}
/** Salvează o potrivire ca lead, legat de cerere și de proprietate, ca butonul „Salvează lead” din Matching. */
export function createMobileMatchLead(input: CreateMobileMatchLeadInput): Promise<CreateMobileMatchLeadOutput> {
  return api.post<CreateMobileMatchLeadOutput>(`/api/public/mobile/matches`, input).then((data) => _knownEnums(data, {"props":{"stage":{"enum":["new","contacted","qualified","viewing","offer","negotiation","transaction","won","lost"]}}}) as CreateMobileMatchLeadOutput);
}

export interface CreateMobilePropertyInput {
  title: string;
  propertyType: "apartment" | "studio" | "house" | "land" | "commercial" | "office" | "industrial";
  forSale: boolean;
  forRent: boolean;
  salePrice: number | null;
  saleCurrency: "EUR" | "RON" | "USD";
  rentPrice: number | null;
  rentCurrency: "EUR" | "RON" | "USD";
  pricePlusVat?: boolean;
  rooms: number | null;
  bathrooms: number | null;
  usableSurface: number | null;
  landSurface: number | null;
  floorLabel: string | null;
  floor: number | null;
  buildingFloors: number | null;
  buildYear: number | null;
  locality: {
    name: string;
    county: string;
    sirutaCode: number | null;
    uatSirutaCode: number | null;
    countySirutaCode: number | null;
  } | null;
  district: string;
  address: string;
  description: string;
  internalNotes: string;
  ownerContactId: string | null;
  commission: string;
  landType: string | null;
  streetFrontage: number | null;
  streetSurface: string | null;
}
export interface CreateMobilePropertyOutput {
  id: string;
}
/** Adaugă o proprietate ca ciornă, cu agentul care o adaugă drept responsabil. */
export function createMobileProperty(input: CreateMobilePropertyInput): Promise<CreateMobilePropertyOutput> {
  return api.post<CreateMobilePropertyOutput>(`/api/public/mobile/properties`, input);
}

export interface CreateMobileRequestInput {
  title?: string;
  kind: "buy" | "rent" | "invest";
  contactId?: string | null;
  propertyType?: string | null;
  budgetMin?: number | null;
  budgetMax?: number | null;
  currency?: "EUR" | "RON" | "USD";
  /**
   * @maxItems 20
   */
  cities?: string[];
  /**
   * @maxItems 40
   */
  areas?: string[];
  roomsMin?: number | null;
  roomsMax?: number | null;
  surfaceMin?: number | null;
  furnished?: boolean;
  wantsParking?: boolean;
  wantsBalcony?: boolean;
  priority?: "low" | "medium" | "high";
  status?: "new" | "active" | "working" | "paused" | "solved" | "lost";
  notes?: string;
}
export interface CreateMobileRequestOutput {
  id: string;
  title: string;
  kind: "buy" | "rent" | "invest" | "__unknown__";
  propertyType: string | null;
  budgetMin: number | null;
  budgetMax: number | null;
  currency: string;
  cities: string[];
  areas: string[];
  roomsMin: number | null;
  roomsMax: number | null;
  status: string;
  priority: string;
  contact: {
    id: string;
    name: string;
    phone: string | null;
  } | null;
  createdAt: string;
  surfaceMin: number | null;
  floorPreference: string | null;
  furnished: boolean;
  wantsParking: boolean;
  wantsBalcony: boolean;
  features: string[];
  term: string | null;
  source: string | null;
  notes: string;
}
/** Adaugă o cerere asignată agentului care o creează. */
export function createMobileRequest(input: CreateMobileRequestInput): Promise<CreateMobileRequestOutput> {
  return api.post<CreateMobileRequestOutput>(`/api/public/mobile/requests`, input).then((data) => _knownEnums(data, {"props":{"kind":{"enum":["buy","rent","invest"]}}}) as CreateMobileRequestOutput);
}

export interface CreateMobileReservationInput {
  templateId: string;
  propertyId?: string;
  leadId?: string;
  secondLanguage?: string;
  requestId?: string;
  form: {
    stage: string;
    completionDate: string;
    address: string;
    apartment: string;
    staircase: string;
    floor: string;
    rooms: string;
    landBook: string;
    landBookNumber: string;
    cadastralNumber: string;
    uat: string;
    parking: string;
    parkingNumber: string;
    landShare: string;
    roadShare: string;
    roadShareValue: string;
    roadCadastralNumber: string;
    priceEur: string;
    vat: string;
    vatRate: string;
    payment: string;
    creditEur: string;
    reservationEur: string;
    reservationMethod: string;
    omitBankAccount?: string;
    notary: string;
    deedDate: string;
    buyerCommission: string;
    locality: string;
  };
  buyer: {
    fullName: string;
    email: string;
    phone: string;
    address: string;
    cnp: string;
    idSeries: string;
    idNumber: string;
    idIssuer: string;
    idIssuedOn: string;
    birthDate: string;
    citizenship: string;
    docType?: "ci" | "cei" | "pasaport" | "permis_sedere" | "altul";
    addressSource?: "act" | "certificat_domiciliu" | "manual";
    contactId?: string;
    saveIdentity?: boolean;
    scanned?: boolean;
    /**
     * @maxItems 20
     */
    pending?: string[];
    needsAddress?: boolean;
    scannedAddress?: string;
  };
  buyer2?: {
    fullName: string;
    email: string;
    phone: string;
    address: string;
    cnp: string;
    idSeries: string;
    idNumber: string;
    idIssuer: string;
    idIssuedOn: string;
    birthDate: string;
    citizenship: string;
    docType?: "ci" | "cei" | "pasaport" | "permis_sedere" | "altul";
    addressSource?: "act" | "certificat_domiciliu" | "manual";
    contactId?: string;
    saveIdentity?: boolean;
    scanned?: boolean;
    /**
     * @maxItems 20
     */
    pending?: string[];
    needsAddress?: boolean;
    scannedAddress?: string;
  };
}
export interface CreateMobileReservationOutput {
  id: string;
  warning: string | null;
}
/** Creează contractul de rezervare cu funcția de pe site; aceeași cerere retrimisă întoarce același contract. */
export function createMobileReservation(input: CreateMobileReservationInput): Promise<CreateMobileReservationOutput> {
  return api.post<CreateMobileReservationOutput>(`/api/public/mobile/reservation-form/create`, input);
}

export interface CreateMobileTicketInput {
  requestId: string;
  subject: string;
  body: string;
  category: "technical" | "billing" | "feature_request" | "data_import" | "account_access" | "other";
  images?: number;
}
export interface CreateMobileTicketOutput {
  id: string;
  message: string;
  repeated: boolean;
}
/** Deschide un tichet de suport, cu imaginile deja încărcate. Aceeași cheie trimisă de două ori nu deschide două tichete. */
export function createMobileTicket(input: CreateMobileTicketInput): Promise<CreateMobileTicketOutput> {
  return api.post<CreateMobileTicketOutput>(`/api/public/mobile/tickets`, input);
}

export interface DecideMobileHabiActionInput {
  source: "crm" | "manager";
  runId: string;
  approved: boolean;
}
export interface DecideMobileHabiActionOutput {
  entries: {
    content: string;
    warnings: string[];
    note: string | null;
    copyable: boolean;
  }[];
  approval: {
    source: "crm" | "manager" | "__unknown__";
    runId: string;
    badge: string;
    title: string;
    entity: string | null;
    precondition: string | null;
    changes: {
      label: string;
      from: string | null;
      to: string;
    }[];
    assignee: string | null;
    dueAt: string | null;
    reason: string | null;
    warnings: string[];
  } | null;
  error: string | null;
}
/** Aprobă sau respinge acțiunea propusă de Habi. Se execută exact acțiunea aprobată, o singură dată; la respingere nu se schimbă nimic. */
export function decideMobileHabiAction(input: DecideMobileHabiActionInput): Promise<DecideMobileHabiActionOutput> {
  return api.post<DecideMobileHabiActionOutput>(`/api/public/mobile/habi/decision`, input).then((data) => _knownEnums(data, {"props":{"approval":{"anyOf":{"object":{"props":{"source":{"enum":["crm","manager"]}}}}}}}) as DecideMobileHabiActionOutput);
}

export interface DecideMobilePlatformPortalRequestInput {
  id: string;
  decision: "approve" | "reject";
  reason?: string;
}
export interface DecideMobilePlatformPortalRequestOutput {
  done: boolean;
  message: string;
  request: {
    id: string;
    agencyName: string;
    portalName: string;
    requested: string;
    note: string | null;
    pending: boolean;
    state: {
      label: string;
      tone: string;
    };
    resolved: string | null;
    approve: {
      question: string;
      warning: string | null;
      confirm: string;
      busy: string;
    } | null;
    reject: {
      question: string;
      warning: string | null;
      confirm: string;
      busy: string;
      reasonLabel: string;
      reasonRequired: boolean;
      reasonMax: number;
    } | null;
    site: {
      label: string;
      note: string;
      url: string;
    } | null;
  };
}
/** Aprobă sau respinge o cerere de activare, cu efectele de pe site. Un portal care cere date de conectare nu se aprobă de aici. O cerere deja rezolvată nu se schimbă. Doar superadmin. */
export function decideMobilePlatformPortalRequest(input: DecideMobilePlatformPortalRequestInput): Promise<DecideMobilePlatformPortalRequestOutput> {
  const { id, ...rest } = input;
  return api.post<DecideMobilePlatformPortalRequestOutput>(`/api/public/mobile/platform/portals/${encodeURIComponent(String(id))}`, rest);
}

export interface DecideMobilePlatformRegistrationInput {
  id: string;
  decision: "approve" | "reject";
  reason?: string;
}
export interface DecideMobilePlatformRegistrationOutput {
  done: boolean;
  message: string;
  request: {
    id: string;
    agencyName: string;
    statusLabel: string;
    statusTone: "waiting" | "good" | "bad" | "quiet" | "__unknown__";
    resolved: string | null;
    anaf: {
      label: string;
      detail: string | null;
      tone: "waiting" | "good" | "bad" | "quiet" | "__unknown__";
    };
    contact: {
      name: string;
      phone: string | null;
      email: string | null;
    };
    sections: {
      title: string;
      lines: {
        label: string;
        value: string;
      }[];
    }[];
    approve: {
      question: string;
      warning: string | null;
      confirm: string;
      busy: string;
    } | null;
    reject: {
      question: string;
      warning: string | null;
      confirm: string;
      busy: string;
      reasonLabel: string;
      reasonRequired: boolean;
      reasonMax: number;
    } | null;
  };
}
/** Aprobă sau respinge o cerere de înscriere, cu aceleași efecte ca pe site. O cerere deja rezolvată nu se schimbă: răspunsul spune de cine. Doar superadmin. */
export function decideMobilePlatformRegistration(input: DecideMobilePlatformRegistrationInput): Promise<DecideMobilePlatformRegistrationOutput> {
  const { id, ...rest } = input;
  return api.post<DecideMobilePlatformRegistrationOutput>(`/api/public/mobile/platform/registrations/${encodeURIComponent(String(id))}`, rest).then((data) => _knownEnums(data, {"props":{"request":{"props":{"statusTone":{"enum":["waiting","good","bad","quiet"]},"anaf":{"props":{"tone":{"enum":["waiting","good","bad","quiet"]}}}}}}}) as DecideMobilePlatformRegistrationOutput);
}

export interface DecideMobilePlatformSubscriptionInput {
  id: string;
  decision: "approve" | "reject";
  reason?: string;
}
export interface DecideMobilePlatformSubscriptionOutput {
  done: boolean;
  message: string;
  request: {
    id: string;
    agencyName: string;
    requestedPlan: string;
    price: string;
    currentPlan: string;
    requester: string;
    note: string | null;
    pending: boolean;
    statusLabel: string;
    statusTone: "waiting" | "good" | "bad" | "quiet" | "__unknown__";
    resolved: string | null;
    approve: {
      question: string;
      warning: string | null;
      confirm: string;
      busy: string;
    } | null;
    reject: {
      question: string;
      warning: string | null;
      confirm: string;
      busy: string;
      reasonLabel: string;
      reasonRequired: boolean;
      reasonMax: number;
    } | null;
  };
}
/** Activează sau respinge o cerere de abonament, cu aceleași efecte ca pe site (perioada propusă de site, de azi). O cerere deja rezolvată nu se schimbă. Doar superadmin. */
export function decideMobilePlatformSubscription(input: DecideMobilePlatformSubscriptionInput): Promise<DecideMobilePlatformSubscriptionOutput> {
  const { id, ...rest } = input;
  return api.post<DecideMobilePlatformSubscriptionOutput>(`/api/public/mobile/platform/subscriptions/${encodeURIComponent(String(id))}`, rest).then((data) => _knownEnums(data, {"props":{"request":{"props":{"statusTone":{"enum":["waiting","good","bad","quiet"]}}}}}) as DecideMobilePlatformSubscriptionOutput);
}

export interface DeleteMobileContactsInput {
  /**
   * @minItems 1
   * @maxItems 500
   */
  ids: string[];
  confirmCount?: number;
}
export interface DeleteMobileContactsOutput {
  deleted: string[];
  skipped: {
    contactId: string;
    contractId: string;
    reason: string;
  }[];
  message: string;
}
/** Șterge definitiv contactele alese; numai administratorul agenției. Cele din contracte nefinalizate sunt sărite. */
export function deleteMobileContacts(input: DeleteMobileContactsInput): Promise<DeleteMobileContactsOutput> {
  return api.post<DeleteMobileContactsOutput>(`/api/public/mobile/contacts/deletion`, input);
}

export interface DeleteMobileFloorPlanInput {
  id: string;
}
export interface DeleteMobileFloorPlanOutput {
  ok: boolean;
  message: string;
}
/** Șterge un plan 3D propriu, împreună cu schița și imaginea generată. */
export function deleteMobileFloorPlan(input: DeleteMobileFloorPlanInput): Promise<DeleteMobileFloorPlanOutput> {
  const { id, ...rest } = input;
  return api.delete<DeleteMobileFloorPlanOutput>(`/api/public/mobile/floor-plans/${encodeURIComponent(String(id))}` + "?input=" + encodeURIComponent(JSON.stringify(rest)));
}

export interface DeleteMobilePropertyInput {
  id: string;
  confirmed: boolean;
}
export interface DeleteMobilePropertyOutput {
  done: boolean;
  message: string;
  withdrawals: number;
}
/** Șterge anunțul după confirmare; retragerile de pe portaluri intră în coadă. */
export function deleteMobileProperty(input: DeleteMobilePropertyInput): Promise<DeleteMobilePropertyOutput> {
  const { id, ...rest } = input;
  return api.post<DeleteMobilePropertyOutput>(`/api/public/mobile/properties/${encodeURIComponent(String(id))}/delete`, rest);
}

export interface DeleteMobilePropertyGooglePostInput {
  id: string;
  confirmed: boolean;
}
export interface DeleteMobilePropertyGooglePostOutput {
  google: {
    title: string;
    text: string;
    profile: string | null;
    reason: string | null;
    state: string;
    stateNote: string | null;
    postedLine: string | null;
    url: string | null;
    posted: boolean;
    draft: {
      text: string;
      cta: string;
      imageId: string | null;
    };
    max: number;
    ctas: {
      id: string;
      label: string;
      hint: string;
    }[];
    actions: {
      publish: string;
      confirm: string;
      warning: string;
      remove: string | null;
      removeQuestion: string;
    };
  } | null;
  gone: boolean;
}
/** Șterge postarea de pe Google, numai cu confirmarea agentului (`confirmed`). */
export function deleteMobilePropertyGooglePost(input: DeleteMobilePropertyGooglePostInput): Promise<DeleteMobilePropertyGooglePostOutput> {
  const { id, ...rest } = input;
  return api.delete<DeleteMobilePropertyGooglePostOutput>(`/api/public/mobile/properties/${encodeURIComponent(String(id))}/promotion/google` + "?input=" + encodeURIComponent(JSON.stringify(rest)));
}

export interface DeleteMobileStudioItemInput {
  id: string;
}
export interface DeleteMobileStudioItemOutput {
  ok: boolean;
  message: string;
}
/** Șterge un rezultat Studio AI propriu, împreună cu fișierele lui. */
export function deleteMobileStudioItem(input: DeleteMobileStudioItemInput): Promise<DeleteMobileStudioItemOutput> {
  const { id, ...rest } = input;
  return api.delete<DeleteMobileStudioItemOutput>(`/api/public/mobile/studio/${encodeURIComponent(String(id))}` + "?input=" + encodeURIComponent(JSON.stringify(rest)));
}

export interface DraftMobileArgusApproachInput {
  id: string;
}
export interface DraftMobileArgusApproachOutput {
  text: string;
}
/** Ciorna AI a mesajului de abordare pentru un anunț Argus, cu regulile și creditele de pe site. Nu trimite nimic. */
export function draftMobileArgusApproach(input: DraftMobileArgusApproachInput): Promise<DraftMobileArgusApproachOutput> {
  const { id, ...rest } = input;
  return api.post<DraftMobileArgusApproachOutput>(`/api/public/mobile/argus/listings/${encodeURIComponent(String(id))}/approach`, rest);
}

export interface DraftMobileOwnerApproachInput {
  id: string;
}
export interface DraftMobileOwnerApproachOutput {
  text: string;
}
/** Ciorna AI a mesajului de abordare pentru proprietar, cu regulile și creditele de pe site. Nu trimite nimic. */
export function draftMobileOwnerApproach(input: DraftMobileOwnerApproachInput): Promise<DraftMobileOwnerApproachOutput> {
  const { id, ...rest } = input;
  return api.post<DraftMobileOwnerApproachOutput>(`/api/public/mobile/owner-listings/${encodeURIComponent(String(id))}/approach`, rest);
}

export interface FillMobileReservationPropertyInput {
  propertyId: string;
  form: {
    stage: string;
    completionDate: string;
    address: string;
    apartment: string;
    staircase: string;
    floor: string;
    rooms: string;
    landBook: string;
    landBookNumber: string;
    cadastralNumber: string;
    uat: string;
    parking: string;
    parkingNumber: string;
    landShare: string;
    roadShare: string;
    roadShareValue: string;
    roadCadastralNumber: string;
    priceEur: string;
    vat: string;
    vatRate: string;
    payment: string;
    creditEur: string;
    reservationEur: string;
    reservationMethod: string;
    omitBankAccount?: string;
    notary: string;
    deedDate: string;
    buyerCommission: string;
    locality: string;
  };
  fill?: {
    [k: string]: string | undefined;
  };
}
export interface FillMobileReservationPropertyOutput {
  id: string;
  label: string;
  form: {
    stage: string;
    completionDate: string;
    address: string;
    apartment: string;
    staircase: string;
    floor: string;
    rooms: string;
    landBook: string;
    landBookNumber: string;
    cadastralNumber: string;
    uat: string;
    parking: string;
    parkingNumber: string;
    landShare: string;
    roadShare: string;
    roadShareValue: string;
    roadCadastralNumber: string;
    priceEur: string;
    vat: string;
    vatRate: string;
    payment: string;
    creditEur: string;
    reservationEur: string;
    reservationMethod: string;
    omitBankAccount?: string;
    notary: string;
    deedDate: string;
    buyerCommission: string;
    locality: string;
  };
  fill: {
    [k: string]: string | undefined;
  };
}
/** Proprietatea aleasă completează adresa, etajul, camerele și prețul în EUR, cu regula site-ului: ce a scris agentul nu se suprascrie. Nu salvează nimic. */
export function fillMobileReservationProperty(input: FillMobileReservationPropertyInput): Promise<FillMobileReservationPropertyOutput> {
  return api.post<FillMobileReservationPropertyOutput>(`/api/public/mobile/reservation-form/property`, input);
}

export interface GenerateMobileAcpReportInput {
  id: string;
  includeAppendix?: boolean;
}
export interface GenerateMobileAcpReportOutput {
  ok: boolean;
  message: string;
}
/** Generează raportul PDF al versiunii alese, cu generatorul site-ului. */
export function generateMobileAcpReport(input: GenerateMobileAcpReportInput): Promise<GenerateMobileAcpReportOutput> {
  const { id, ...rest } = input;
  return api.post<GenerateMobileAcpReportOutput>(`/api/public/mobile/acp/${encodeURIComponent(String(id))}/reports`, rest);
}

export interface GenerateMobileOwnerReportInput {
  id: string;
}
export interface GenerateMobileOwnerReportOutput {
  done: boolean;
  message: string;
}
/** Generează raportul lunii încheiate ca ciornă; nu trimite nimic. */
export function generateMobileOwnerReport(input: GenerateMobileOwnerReportInput): Promise<GenerateMobileOwnerReportOutput> {
  const { id, ...rest } = input;
  return api.post<GenerateMobileOwnerReportOutput>(`/api/public/mobile/properties/${encodeURIComponent(String(id))}/owner-report`, rest);
}

export interface GetMobileAccountDeletionOutput {
  state: "agent" | "sole_admin" | "platform_admin" | "no_admin" | "unavailable" | "__unknown__";
  title: string;
  refusal: string | null;
  intro: string;
  points: string[];
  kept: string | null;
  deadline: string;
  passwordLabel: string;
  passwordHint: string;
  agency: {
    name: string;
    label: string;
    hint: string;
  } | null;
  confirm: string;
  button: string;
  cancel: string;
  confirmWith?: "password" | "google" | "__unknown__";
  google?: {
    label: string;
    hint: string;
    button: string;
    done: string;
  } | null;
}
/** Ce înseamnă „Șterge contul” pentru cel conectat: urmările, termenul și ce are de confirmat. Nu schimbă nimic. */
export function getMobileAccountDeletion(): Promise<GetMobileAccountDeletionOutput> {
  return api.get<GetMobileAccountDeletionOutput>(`/api/public/mobile/account-deletion`).then((data) => _knownEnums(data, {"props":{"state":{"enum":["agent","sole_admin","platform_admin","no_admin","unavailable"]},"confirmWith":{"enum":["password","google"]}}}) as GetMobileAccountDeletionOutput);
}

export interface GetMobileAcpInput {
  id: string;
}
export interface GetMobileAcpOutput {
  id: string;
  title: string;
  eyebrow: string;
  statusLabel: string;
  tone: string;
  description: string;
  badges: {
    label: string;
    tone: string;
  }[];
  error: string | null;
  notice: string | null;
  warning: {
    title: string;
    causes: string[];
  } | null;
  result: {
    label: string;
    value: string;
    hint: string | null;
    strong: boolean;
  }[];
  target: {
    propertyId: string | null;
    title: string;
    location: string | null;
    snapshot: string | null;
    rows: {
      label: string;
      value: string;
    }[];
  };
  chart: {
    rows: {
      key: string;
      title: string;
      value: string;
      share: number;
    }[];
    note: string | null;
  };
  chartEmpty: string | null;
  comparablesNote: string;
  comparablesEmpty: string | null;
  comparables: {
    key: string;
    title: string;
    imageUrl: string | null;
    url: string | null;
    badges: {
      label: string;
      tone: string;
    }[];
    source: string;
    facts: string;
    reason: string;
    review: string | null;
    time: string | null;
    price: string;
    listed: string;
    perSqm: string | null;
    score: number;
    selected: boolean;
    suspect: boolean;
    actions: {
      override: string;
      label: string;
    }[];
    scores: {
      label: string;
      value: string;
    }[];
    adjustments: {
      label: string;
      basis: string;
      amount: string;
      positive: boolean;
    }[];
    adjustmentsEmpty: string | null;
    adjustmentsTotal: string | null;
  }[];
  sources: {
    name: string;
    used: string;
    outcome: string | null;
  }[];
  published: {
    title: string;
    intro: string;
    lines: {
      label: string;
      value: string;
    }[];
    note: string | null;
  }[];
  explanation: string[];
  weights: {
    label: string;
    value: string;
  }[];
  thresholds: string;
  notes: string[];
  rerunLabel: string;
  review: {
    label: string;
    cost: number;
    note: string;
    canRun: boolean;
  } | null;
  webNote: string;
}
/** Rezultatul unei analize: valori, încredere, explicații și comparabile, scrise de server ca pe site. */
export function getMobileAcp(input: GetMobileAcpInput): Promise<GetMobileAcpOutput> {
  const { id, ...rest } = input;
  return api.get<GetMobileAcpOutput>(`/api/public/mobile/acp/${encodeURIComponent(String(id))}` + "?input=" + encodeURIComponent(JSON.stringify(rest)));
}

export interface GetMobileAcpFormInput {
  q?: string;
  propertyId?: string;
}
export interface GetMobileAcpFormOutput {
  properties: {
    id: string;
    label: string;
    title: string;
    rows: {
      label: string;
      value: string;
    }[];
  }[];
  sources: {
    key: string;
    name: string;
    description: string;
    enabled: boolean;
  }[];
  note: string;
}
/** „Analiză nouă”: proprietățile de ales, cu rândurile lor, și sursele de comparabile de pe site. */
export function getMobileAcpForm(input: GetMobileAcpFormInput = {}): Promise<GetMobileAcpFormOutput> {
  return api.get<GetMobileAcpFormOutput>(`/api/public/mobile/acp/form` + "?input=" + encodeURIComponent(JSON.stringify(input)));
}

export interface GetMobileAcpReportUrlInput {
  reportId: string;
}
export interface GetMobileAcpReportUrlOutput {
  url: string;
}
/** Adresa temporară (10 minute) a PDF-ului unui raport, pentru deschidere sau distribuire. */
export function getMobileAcpReportUrl(input: GetMobileAcpReportUrlInput): Promise<GetMobileAcpReportUrlOutput> {
  return api.post<GetMobileAcpReportUrlOutput>(`/api/public/mobile/acp/report-url`, input);
}

export interface GetMobileAgencyPortalInput {
  id: string;
}
export interface GetMobileAgencyPortalOutput {
  id: string;
  name: string;
  logos: string[];
  stateLabel: string;
  stateTone: "good" | "waiting" | "bad" | "quiet" | "__unknown__";
  kind: "direct" | "confirmation" | "notice" | "site" | "__unknown__";
  hint: string | null;
  blocks: {
    title: string | null;
    text: string;
    tone: "plain" | "bad" | "warn" | "__unknown__";
  }[];
  steps: {
    title: string;
    detail: string;
    done: boolean;
  }[];
  rules: {
    label: string;
    text: string;
  }[];
  consent: string | null;
  missing: string[];
  figures: string | null;
  actions: {
    id: "activate" | "request" | "cancel_request" | "deactivate" | "__unknown__";
    label: string;
    style: "primary" | "plain" | "danger" | "__unknown__";
    question: string | null;
    questionDetail: string | null;
    confirmLabel: string | null;
    needsConsent: boolean;
    disabled: string | null;
  }[];
  links: {
    label: string;
    url: string;
  }[];
}
/** Pagina unui portal din Setări → Portaluri: starea, pașii și textele lui, ce lipsește și butoanele permise pe telefon. */
export function getMobileAgencyPortal(input: GetMobileAgencyPortalInput): Promise<GetMobileAgencyPortalOutput> {
  const { id, ...rest } = input;
  return api.get<GetMobileAgencyPortalOutput>(`/api/public/mobile/portals/${encodeURIComponent(String(id))}` + "?input=" + encodeURIComponent(JSON.stringify(rest))).then((data) => _knownEnums(data, {"props":{"stateTone":{"enum":["good","waiting","bad","quiet"]},"kind":{"enum":["direct","confirmation","notice","site"]},"blocks":{"items":{"props":{"tone":{"enum":["plain","bad","warn"]}}}},"actions":{"items":{"props":{"id":{"enum":["activate","request","cancel_request","deactivate"]},"style":{"enum":["primary","plain","danger"]}}}}}}) as GetMobileAgencyPortalOutput);
}

export interface GetMobileAgencySettingsOutput {
  canEdit: boolean;
  readOnlyNote: string | null;
  groups: {
    title: string;
    description: string;
    lines: {
      label: string;
      value: string;
    }[];
    fields: {
      key: string;
      label: string;
      value: string;
      keyboard: string;
      multiline: boolean;
      placeholder: string | null;
    }[];
  }[];
  logo: {
    url: string | null;
    note: string;
  };
  seriesTitle: string;
  series: {
    kind: string;
    label: string;
    series: string;
    nextNumber: number;
    next: string;
  }[];
  plan: {
    label: string;
    value: string;
    note: string;
  };
  webNote: string;
}
/** Datele agenției, contactul, sigla și seriile de numerotare a contractelor; doar pentru administratorul agenției. Fără chei, tokenuri sau date de plată. */
export function getMobileAgencySettings(): Promise<GetMobileAgencySettingsOutput> {
  return api.get<GetMobileAgencySettingsOutput>(`/api/public/mobile/agency-settings`);
}

export interface GetMobileAiConsentOutput {
  required: boolean;
  accepted: boolean;
  version: string;
  status: string;
  title: string;
  intro: string;
  sections: {
    title: string;
    lines: string[];
  }[];
  providersTitle: string;
  providers: {
    name: string;
    receives: string;
  }[];
  accept: string;
  decline: string;
  withdraw: string;
  privacyLabel: string;
  privacyUrl: string;
}
/** Acordul pentru AI al celui conectat și textul de arătat: ce date pleacă, cine le primește și pentru ce. */
export function getMobileAiConsent(): Promise<GetMobileAiConsentOutput> {
  return api.get<GetMobileAiConsentOutput>(`/api/public/mobile/ai-consent`);
}

export interface GetMobileAiOverviewOutput {
  used: number;
  limit: number;
  resetOn: string | null;
  descriptionEnabled: boolean;
  descriptionCost: number;
  correctionEnabled: boolean;
  correctionCost: number;
  suggestionsEnabled: boolean;
  suggestionsCost: number;
  leadAssistEnabled: boolean;
  leadAssistCost: number;
  summaryEnabled: boolean;
  summaryCost: number;
  assistantEnabled: boolean;
  autofillEnabled: boolean;
  autofillCost: number;
  callNoteEnabled: boolean;
  callNoteCost: number;
  studioEnabled?: boolean;
  floorPlannerEnabled?: boolean;
}
/** Creditele AI ale agenției în luna curentă, costurile și funcțiile AI pornite pentru agenție. */
export function getMobileAiOverview(): Promise<GetMobileAiOverviewOutput> {
  return api.get<GetMobileAiOverviewOutput>(`/api/public/mobile/ai`);
}

export interface GetMobileArgusContactInput {
  id: string;
}
export interface GetMobileArgusContactOutput {
  phones: string[];
}
/** Telefoanele proprietarului unui anunț Argus; se cer doar la apăsarea agentului. */
export function getMobileArgusContact(input: GetMobileArgusContactInput): Promise<GetMobileArgusContactOutput> {
  const { id, ...rest } = input;
  return api.post<GetMobileArgusContactOutput>(`/api/public/mobile/argus/listings/${encodeURIComponent(String(id))}/contact`, rest);
}

export interface GetMobileArgusListingInput {
  id: string;
}
export interface GetMobileArgusListingOutput {
  id: string;
  title: string;
  price: number | null;
  currency: string;
  rooms: number | null;
  surface: number | null;
  yearBuilt: number | null;
  floor: string | null;
  place: string | null;
  sourceName: string | null;
  url: string | null;
  date: string | null;
  listedByLabel: string | null;
  transactionLabel: string | null;
  propertyTypeLabel: string | null;
  hasImage: boolean;
  description: string | null;
  images: {
    full: string;
    thumb: string | null;
  }[];
  details: {
    label: string;
    value: string;
  }[];
  mapUrl: string | null;
}
/** Fișa unui anunț Argus: descriere, poze, detalii și linkul original. Fără telefon. */
export function getMobileArgusListing(input: GetMobileArgusListingInput): Promise<GetMobileArgusListingOutput> {
  const { id, ...rest } = input;
  return api.get<GetMobileArgusListingOutput>(`/api/public/mobile/argus/listings/${encodeURIComponent(String(id))}` + "?input=" + encodeURIComponent(JSON.stringify(rest)));
}

export interface GetMobileArgusStatusOutput {
  connected: boolean;
  canConnect: boolean;
  approachEnabled: boolean;
  approachCost: number;
}
/** Starea filei Argus pentru agenția apelantului: conectat sau nu, cine îl poate conecta și costul mesajului de abordare. Fără cheie și fără token. */
export function getMobileArgusStatus(): Promise<GetMobileArgusStatusOutput> {
  return api.get<GetMobileArgusStatusOutput>(`/api/public/mobile/argus`);
}

export interface GetMobileCollaborationOutput {
  participating: boolean;
  notice: {
    title: string;
    text: string;
  } | null;
  intro: string;
  types: {
    value: string;
    label: string;
  }[];
  transactions: {
    value: string;
    label: string;
  }[];
  sorts: {
    value: string;
    label: string;
  }[];
  agencies: {
    id: string;
    name: string;
  }[];
  places: {
    value: string;
    label: string;
    count: number;
  }[];
}
/** Colaborare: dacă agenția participă și alegerile din filtre (tipuri, agenții, locuri, sortări), ca pe site. */
export function getMobileCollaboration(): Promise<GetMobileCollaborationOutput> {
  return api.get<GetMobileCollaborationOutput>(`/api/public/mobile/collaboration`);
}

export interface GetMobileCollaborationOfferInput {
  id: string;
}
export interface GetMobileCollaborationOfferOutput {
  id: string;
  title: string;
  price: number | null;
  currency: string;
  typeLabel: string;
  transactionLabel: string | null;
  rooms: number | null;
  surface: number | null;
  place: string;
  commissionPercent: number | null;
  agencyName: string;
  images: string[];
  bathrooms: number | null;
  floor: number | null;
  buildYear: number | null;
  reference: string | null;
  terms: string | null;
  description: string | null;
  imported: {
    propertyId: string;
    reference: string | null;
    importedByName: string;
    importedByMe: boolean;
    importedAt: string;
    canOpen: boolean;
  } | null;
}
/** Fișa unei oferte partenere: pozele și datele pe care le arată site-ul, plus importul activ al agenției. */
export function getMobileCollaborationOffer(input: GetMobileCollaborationOfferInput): Promise<GetMobileCollaborationOfferOutput> {
  const { id, ...rest } = input;
  return api.get<GetMobileCollaborationOfferOutput>(`/api/public/mobile/collaboration/offers/${encodeURIComponent(String(id))}` + "?input=" + encodeURIComponent(JSON.stringify(rest)));
}

export interface GetMobileCollaborationProposalInput {
  id: string;
}
export interface GetMobileCollaborationProposalOutput {
  id: string;
  propertyTitle: string;
  propertyCity: string | null;
  propertyPrice: number | null;
  propertyCurrency: string;
  commissionPercent: number | null;
  status: "pending" | "accepted" | "viewing" | "declined" | "closed" | "__unknown__";
  statusLabel: string;
  statusTone: "info" | "success" | "primary" | "danger" | "neutral" | "__unknown__";
  clientLabel: string;
  message: string | null;
  createdAt: string;
  updatedAt: string;
  ownerAgencyName: string;
  requesterAgencyName: string;
  requesterAgentName: string | null;
  direction: "outgoing" | "incoming" | "__unknown__";
  messageCount: number;
  photoUrl: string | null;
  messages: {
    id: string;
    body: string;
    createdAt: string;
    senderName: string | null;
    agencyName: string;
    mine: boolean;
  }[];
  canChangeStatus: boolean;
  statuses: {
    value: "pending" | "accepted" | "viewing" | "declined" | "closed" | "__unknown__";
    label: string;
  }[];
  moderation?: {
    blocked: boolean;
    blockedByMyAgency: boolean;
    canBlock: boolean;
    canUnblock: boolean;
    agencyName: string;
    notice: string | null;
    blockNote?: string | null;
    reasons: {
      value: string;
      label: string;
    }[];
    detailsMax: number;
  };
}
/** O propunere a agenției, cu discuția ei și stările care se pot alege. */
export function getMobileCollaborationProposal(input: GetMobileCollaborationProposalInput): Promise<GetMobileCollaborationProposalOutput> {
  const { id, ...rest } = input;
  return api.get<GetMobileCollaborationProposalOutput>(`/api/public/mobile/collaboration/proposals/${encodeURIComponent(String(id))}` + "?input=" + encodeURIComponent(JSON.stringify(rest))).then((data) => _knownEnums(data, {"props":{"status":{"enum":["pending","accepted","viewing","declined","closed"]},"statusTone":{"enum":["info","success","primary","danger","neutral"]},"direction":{"enum":["outgoing","incoming"]},"statuses":{"items":{"props":{"value":{"enum":["pending","accepted","viewing","declined","closed"]}}}}}}) as GetMobileCollaborationProposalOutput);
}

export interface GetMobileCommissionInput {
  id: string;
}
export interface GetMobileCommissionOutput {
  id: string;
  title: string;
  status: string;
  statusLabel: string;
  tone: string;
  collectedAt: string | null;
  editable: boolean;
  lock: string | null;
  rows: {
    label: string;
    value: string;
  }[];
  statuses: {
    value: string;
    label: string;
  }[];
}
/** Fișa unui comision, cu sumele în moneda în care a fost salvat și cu stările pe care le poate primi. */
export function getMobileCommission(input: GetMobileCommissionInput): Promise<GetMobileCommissionOutput> {
  const { id, ...rest } = input;
  return api.get<GetMobileCommissionOutput>(`/api/public/mobile/commissions/${encodeURIComponent(String(id))}` + "?input=" + encodeURIComponent(JSON.stringify(rest)));
}

export interface GetMobileCommissionFormInput {
  id?: string;
  contractId?: string;
  propertyId?: string;
}
export interface GetMobileCommissionFormOutput {
  title: string;
  id: string | null;
  key: string | null;
  isAdmin: boolean;
  values: {
    agentId: string;
    transactionDate: string;
    transactionKind: string;
    propertyType: string;
    propertyId: string | null;
    contactId: string | null;
    locationText: string;
    transactionValue: string;
    agencyCommission: string;
    agentAmount: string;
    currency: string;
    payer: string;
    status: string;
    collectedAt: string;
    notes: string;
  };
  propertyLabel: string | null;
  contactLabel: string | null;
  choices: {
    agents: {
      value: string;
      label: string;
    }[];
    kinds: {
      value: string;
      label: string;
    }[];
    types: {
      value: string;
      label: string;
    }[];
    payers: {
      value: string;
      label: string;
    }[];
    statuses: {
      value: string;
      label: string;
    }[];
    currencies: {
      value: string;
      label: string;
    }[];
  };
}
/** Formularul unui comision: gol, precompletat dintr-un contract sau dintr-o proprietate, ori cu valorile unui comision salvat. */
export function getMobileCommissionForm(input: GetMobileCommissionFormInput = {}): Promise<GetMobileCommissionFormOutput> {
  return api.get<GetMobileCommissionFormOutput>(`/api/public/mobile/commissions/form` + "?input=" + encodeURIComponent(JSON.stringify(input)));
}

export interface GetMobileCommissionReportInput {
  preset?: "week" | "month" | "year" | "custom";
  from?: string | "";
  to?: string | "";
  agent?: string;
  currency?: "EUR" | "RON";
}
export interface GetMobileCommissionReportOutput {
  preset: string;
  presets: {
    value: string;
    label: string;
  }[];
  currency: string;
  from: string;
  to: string;
  range: string;
  isAdmin: boolean;
  agents: {
    value: string;
    label: string;
  }[];
  kpis: {
    label: string;
    value: string;
    tone: string;
    previous: string;
    lastYear: string;
  }[];
  monthly: {
    title: string;
    note: string;
    currentLabel: string;
    lastYearLabel: string;
    rows: {
      label: string;
      current: string;
      currentShare: number;
      lastYear: string;
      lastYearShare: number;
    }[];
  };
  breakdowns: {
    title: string;
    note: string;
    rows: {
      label: string;
      value: string;
      share: number;
      count: number;
    }[];
  }[];
  empty: string | null;
  webNote: string;
}
/** Raportul de comisioane pe perioada aleasă, cu indicatorii, comparațiile și împărțirile site-ului, în moneda de afișare. */
export function getMobileCommissionReport(input: GetMobileCommissionReportInput = {}): Promise<GetMobileCommissionReportOutput> {
  return api.get<GetMobileCommissionReportOutput>(`/api/public/mobile/commissions/report` + "?input=" + encodeURIComponent(JSON.stringify(input)));
}

export interface GetMobileContactInput {
  id: string;
}
export interface GetMobileContactOutput {
  id: string;
  name: string;
  type: "owner" | "buyer" | "tenant" | "investor" | "agent" | "partner" | "developer" | "company" | "__unknown__";
  phone: string | null;
  email: string | null;
  company: string | null;
  consent: boolean;
  firstName: string;
  lastName: string;
  source: string | null;
  notes: string;
  consentMethod: string | null;
  consentAt: string | null;
  createdAt: string;
  requests: {
    id: string;
    title: string;
    kind: "buy" | "rent" | "invest" | "__unknown__";
    propertyType: string | null;
    budgetMin: number | null;
    budgetMax: number | null;
    currency: string;
    cities: string[];
    areas: string[];
    roomsMin: number | null;
    roomsMax: number | null;
    status: string;
    priority: string;
    contact: {
      id: string;
      name: string;
      phone: string | null;
    } | null;
    createdAt: string;
  }[];
}
/** Fișa unui contact, cu acordul și cererile lui. */
export function getMobileContact(input: GetMobileContactInput): Promise<GetMobileContactOutput> {
  const { id, ...rest } = input;
  return api.get<GetMobileContactOutput>(`/api/public/mobile/contacts/${encodeURIComponent(String(id))}` + "?input=" + encodeURIComponent(JSON.stringify(rest))).then((data) => _knownEnums(data, {"props":{"type":{"enum":["owner","buyer","tenant","investor","agent","partner","developer","company"]},"requests":{"items":{"props":{"kind":{"enum":["buy","rent","invest"]}}}}}}) as GetMobileContactOutput);
}

export interface GetMobileContractInput {
  id: string;
}
export interface GetMobileContractOutput {
  id: string;
  title: string;
  kind: string;
  kindLabel: string;
  status: string;
  statusLabel: string;
  statusTone: "neutral" | "success" | "warning" | "info" | "danger" | "__unknown__";
  number: string | null;
  clientName: string | null;
  propertyTitle: string | null;
  createdAt: string;
  signedAt: string | null;
  partiesTotal: number;
  partiesSigned: number;
  sentAt: string | null;
  property: {
    id: string;
    title: string | null;
    reference: string | null;
  } | null;
  contactId: string | null;
  price: number | null;
  currency: string | null;
  commission: string | null;
  durationDays: number | null;
  language: {
    code: string | null;
    name: string | null;
    label: string;
  } | null;
  translation: {
    verified: boolean;
    verifiedByName: string | null;
    verifiedAt: string | null;
    canVerify: boolean;
    locked: boolean;
    problem: string | null;
  } | null;
  text: {
    ro: string;
    translated: string | null;
  }[];
  gdprNotice:
    | {
        ro: string;
        translated: string | null;
      }[]
    | null;
  inventory:
    | {
        name: string;
        quantity: number;
        condition: string;
        notes: string;
        translatedName: string | null;
        translatedCondition: string | null;
        translatedNotes: string | null;
      }[]
    | null;
  parties: {
    id: string;
    roleLabel: string;
    fullName: string;
    email: string | null;
    phone: string | null;
    state: "signed" | "link" | "waiting" | "__unknown__";
    stateLabel: string;
    signedAt: string | null;
    linkExpiresAt: string | null;
    canSend: boolean;
    canSignHere?: boolean;
  }[];
  send: {
    possible: boolean;
    refusal: string | null;
  };
  canCancel: boolean;
  canEditInventory?: boolean;
  inventoryConditions?: string[];
}
/** Fișa unui contract: datele principale, părțile cu starea semnăturii, a doua limbă și textul pentru citire. Fără date de act. */
export function getMobileContract(input: GetMobileContractInput): Promise<GetMobileContractOutput> {
  const { id, ...rest } = input;
  return api.get<GetMobileContractOutput>(`/api/public/mobile/contracts/${encodeURIComponent(String(id))}` + "?input=" + encodeURIComponent(JSON.stringify(rest))).then((data) => _knownEnums(data, {"props":{"statusTone":{"enum":["neutral","success","warning","info","danger"]},"parties":{"items":{"props":{"state":{"enum":["signed","link","waiting"]}}}}}}) as GetMobileContractOutput);
}

export interface GetMobileContractContactInput {
  id: string;
}
export interface GetMobileContractContactOutput {
  id: string;
  fullName: string;
  email: string;
  phone: string;
  canAccessIdentity: boolean;
  identity: {
    fullName: string;
    address: string;
    citizenship: string;
    idIssuer: string;
    idIssuedOn: string;
    birthDate: string;
  } | null;
  storedNote: string | null;
}
/** Contactul ales pentru o parte a contractului: numele, emailul, telefonul și datele din fișa lui care nu sunt numere de act. */
export function getMobileContractContact(input: GetMobileContractContactInput): Promise<GetMobileContractContactOutput> {
  return api.get<GetMobileContractContactOutput>(`/api/public/mobile/contract-form/contact` + "?input=" + encodeURIComponent(JSON.stringify(input)));
}

export interface GetMobileContractFormInput {
  propertyId?: string;
  contactId?: string;
  leadId?: string;
}
export interface GetMobileContractFormOutput {
  kinds: {
    kind: "rent_agreement" | "exclusive_representation" | "commission" | "loan_for_use" | "viewing" | "__unknown__";
    label: string;
    templates: {
      id: string;
      name: string;
    }[];
    note: string | null;
    slots: {
      target: "landlord" | "tenant" | "beneficiary" | "client" | "lender" | "borrower" | "__unknown__";
      label: string;
      title: string;
      linkable: boolean;
      second?: {
        add: string;
        drop: string;
        title: string;
        label: string;
        linkable: boolean;
      };
    }[];
    inventory: boolean;
    startTarget: "landlord" | "tenant" | "beneficiary" | "client" | "lender" | "borrower" | "__unknown__";
  }[];
  languages: {
    code: string;
    name: string;
    nativeName: string;
  }[];
  noLanguageLabel: string;
  choices: {
    clientCapacities: string[];
    transactionTypes: string[];
    paymentMoments: string[];
    usePurposes: string[];
    inventoryConditions: string[];
    docTypes: {
      value: string;
      label: string;
      hint: string;
    }[];
    exclusiveProperty: {
      value: string;
      label: string;
    }[];
  };
  defaults: {
    classic: {
      manualPropertyAddress: string;
      manualRooms: string;
      destination: string;
      durationMonths: string;
      startDate: string;
      rent: string;
      currency: string;
      deposit: string;
      includeInventory: boolean;
      /**
       * @maxItems 100
       */
      inventory: {
        name: string;
        quantity: number;
        condition: string;
        notes: string;
      }[];
      commission: string;
      negotiable: "DA" | "NU" | "__unknown__";
      exclusiveProperty: {
        locality: string;
        street: string;
        streetNumber: string;
        county: string;
        rooms: string;
        layout: string;
        floor: string;
        comfort: string;
        bathrooms: string;
        balconies: string;
        usableSurface: string;
        price: string;
        currency: string;
      };
    };
    c5: {
      locality: string;
      copies: string;
      clientCapacity: string;
      transactionType: string;
      commission: string;
      durationMonths: string;
      paymentMoment: string;
      protectionMonths: string;
      propertyAddress: string;
      landBook: string;
      cadastralNumber: string;
      usePurpose: string;
      loanIndefinite: boolean;
      loanMonths: string;
      startDate: string;
      viewingDate: string;
      /**
       * @maxItems 100
       */
      viewingPropertyIds: string[];
    };
    party: {
      fullName: string;
      email: string;
      phone: string;
      address: string;
      cnp: string;
      idSeries: string;
      idNumber: string;
      idIssuer: string;
      idIssuedOn: string;
      birthDate: string;
      citizenship: string;
      docType?: "ci" | "cei" | "pasaport" | "permis_sedere" | "altul" | "__unknown__";
      addressSource?: "act" | "certificat_domiciliu" | "manual" | "__unknown__";
      contactId?: string;
      saveIdentity?: boolean;
      scanned?: boolean;
      /**
       * @maxItems 20
       */
      pending?: string[];
      needsAddress?: boolean;
      scannedAddress?: string;
    };
  };
  texts: {
    scanPrivacy: string;
    scanHint: string;
    inventoryNote: string;
    translationWait: string;
  };
  reservation?: boolean;
  start: {
    property: {
      id: string;
      label: string;
      address: string;
      classic: {
        rent: string;
        currency: string;
        commission: string;
        negotiable: "DA" | "NU" | "__unknown__";
        exclusiveProperty: {
          locality: string;
          street: string;
          streetNumber: string;
          county: string;
          rooms: string;
          layout: string;
          floor: string;
          comfort: string;
          bathrooms: string;
          balconies: string;
          usableSurface: string;
          price: string;
          currency: string;
        };
      };
      c5: {
        propertyAddress: string;
        commission: {
          sale: string;
          rent: string;
        };
      };
      owner: {
        id: string;
        fullName: string;
        email: string;
        phone: string;
      } | null;
    } | null;
    contact: {
      id: string;
      fullName: string;
      email: string;
      phone: string;
      canAccessIdentity: boolean;
      identity: {
        fullName: string;
        address: string;
        citizenship: string;
        idIssuer: string;
        idIssuedOn: string;
        birthDate: string;
      } | null;
      storedNote: string | null;
    } | null;
    leadId: string | null;
    person: {
      fullName: string;
      email: string;
      phone: string;
    } | null;
  };
}
/** Formularul „Contract nou”: tipurile cu șabloanele și părțile lor, limbile, listele de alegeri și valorile implicite de pe site; cu o proprietate, un contact sau un lead, datele lor vin completate. */
export function getMobileContractForm(input: GetMobileContractFormInput = {}): Promise<GetMobileContractFormOutput> {
  return api.get<GetMobileContractFormOutput>(`/api/public/mobile/contract-form` + "?input=" + encodeURIComponent(JSON.stringify(input))).then((data) => _knownEnums(data, {"props":{"kinds":{"items":{"props":{"kind":{"enum":["rent_agreement","exclusive_representation","commission","loan_for_use","viewing"]},"slots":{"items":{"props":{"target":{"enum":["landlord","tenant","beneficiary","client","lender","borrower"]}}}},"startTarget":{"enum":["landlord","tenant","beneficiary","client","lender","borrower"]}}}},"defaults":{"props":{"classic":{"props":{"negotiable":{"enum":["DA","NU"]}}},"party":{"props":{"docType":{"enum":["ci","cei","pasaport","permis_sedere","altul"]},"addressSource":{"enum":["act","certificat_domiciliu","manual"]}}}}},"start":{"props":{"property":{"anyOf":{"object":{"props":{"classic":{"props":{"negotiable":{"enum":["DA","NU"]}}}}}}}}}}}) as GetMobileContractFormOutput);
}

export interface GetMobileContractPropertyInput {
  id: string;
}
export interface GetMobileContractPropertyOutput {
  id: string;
  label: string;
  address: string;
  classic: {
    rent: string;
    currency: string;
    commission: string;
    negotiable: "DA" | "NU" | "__unknown__";
    exclusiveProperty: {
      locality: string;
      street: string;
      streetNumber: string;
      county: string;
      rooms: string;
      layout: string;
      floor: string;
      comfort: string;
      bathrooms: string;
      balconies: string;
      usableSurface: string;
      price: string;
      currency: string;
    };
  };
  c5: {
    propertyAddress: string;
    commission: {
      sale: string;
      rent: string;
    };
  };
  owner: {
    id: string;
    fullName: string;
    email: string;
    phone: string;
  } | null;
}
/** Ce completează alegerea unei proprietăți într-un contract nou, ca pe site: chiria, comisionul, datele imobilului și proprietarul din CRM. */
export function getMobileContractProperty(input: GetMobileContractPropertyInput): Promise<GetMobileContractPropertyOutput> {
  return api.get<GetMobileContractPropertyOutput>(`/api/public/mobile/contract-form/property` + "?input=" + encodeURIComponent(JSON.stringify(input))).then((data) => _knownEnums(data, {"props":{"classic":{"props":{"negotiable":{"enum":["DA","NU"]}}}}}) as GetMobileContractPropertyOutput);
}

export interface GetMobileDevelopmentInput {
  id: string;
}
export interface GetMobileDevelopmentOutput {
  id: string;
  name: string;
  developer: string | null;
  place: string | null;
  stage: string | null;
  delivery: string | null;
  activeUnits: number;
  totalUnits: number;
  price: string | null;
  agent: string | null;
  status: string;
  statusLabel: string;
  photoUrl: string | null;
  description: string | null;
  rows: {
    label: string;
    value: string;
  }[];
  photos: {
    id: string;
    url: string;
  }[];
  canEdit: boolean;
  form: {
    name: string;
    developerName: string;
    developerWebsite: string;
    developerPhone: string;
    developerEmail: string;
    status: string;
    constructionStage: string;
    deliveryDate: string;
    description: string;
    district: string;
    buildingsCount: string;
    floorsCount: string;
    totalUnits: string;
    priceFrom: string;
    priceTo: string;
    currency: string;
  } | null;
  choices: {
    statuses: {
      key: string;
      label: string;
    }[];
    stages: string[];
    currencies: string[];
  };
  webNote: string;
  allocation: {
    id: string;
    title: string;
    running: boolean;
    failed: boolean;
    processed: number;
    total: number;
    line: string;
    error: string | null;
    details: string[];
  } | null;
  unitOperation: {
    id: string;
    title: string;
    running: boolean;
    failed: boolean;
    processed: number;
    total: number;
    line: string;
    error: string | null;
    details: string[];
  } | null;
}
/** Fișa ansamblului: poze, date principale, descriere, dreptul de editare și ultimele operații din fundal. */
export function getMobileDevelopment(input: GetMobileDevelopmentInput): Promise<GetMobileDevelopmentOutput> {
  const { id, ...rest } = input;
  return api.get<GetMobileDevelopmentOutput>(`/api/public/mobile/developments/${encodeURIComponent(String(id))}` + "?input=" + encodeURIComponent(JSON.stringify(rest)));
}

export interface GetMobileDevelopmentPortalsInput {
  id: string;
}
export interface GetMobileDevelopmentPortalsOutput {
  canEdit: boolean;
  cards: {
    id: string;
    name: string;
    logos: string[];
    checked: boolean;
    parentOnly: boolean;
    locked: string | null;
    working: string | null;
    lines: string[];
    error: string | null;
    link: {
      label: string;
      url: string;
    } | null;
    resume: {
      label: string;
      count: number;
      question: string;
    } | null;
  }[];
  notes: string[];
  running: {
    id: string;
    line: string;
    processed: number;
    total: number;
  }[];
  last: {
    id: string;
    title: string;
    line: string;
    errors: string[];
  } | null;
  contact: string;
  storia: {
    title: string;
    status: string;
    alerts: string[];
    gate: string | null;
    note: string;
    canPublish: boolean;
    canWithdraw: boolean;
    withdrawQuestion: string;
    units: {
      id: string;
      kind: string;
      status: string;
      error: string | null;
    }[];
  } | null;
}
/** Portalurile ansamblului: bife, stări, mesaje, portalul aflat în lucru și starea Storia, ca pe site. */
export function getMobileDevelopmentPortals(input: GetMobileDevelopmentPortalsInput): Promise<GetMobileDevelopmentPortalsOutput> {
  const { id, ...rest } = input;
  return api.get<GetMobileDevelopmentPortalsOutput>(`/api/public/mobile/developments/${encodeURIComponent(String(id))}/portals` + "?input=" + encodeURIComponent(JSON.stringify(rest)));
}

export interface GetMobileFloorPlanInput {
  id: string;
}
export interface GetMobileFloorPlanOutput {
  item: {
    id: string;
    running: boolean;
    done: boolean;
    statusLabel: string;
    tone: string;
    error: string | null;
    date: string;
    mine: boolean;
    canDelete: boolean;
    outputUrl: string | null;
    sourceUrl: string | null;
  };
}
/** Starea unui plan 3D; unul întrerupt se închide ca eșuat și creditele se restituie, ca pe site. */
export function getMobileFloorPlan(input: GetMobileFloorPlanInput): Promise<GetMobileFloorPlanOutput> {
  const { id, ...rest } = input;
  return api.get<GetMobileFloorPlanOutput>(`/api/public/mobile/floor-plans/${encodeURIComponent(String(id))}` + "?input=" + encodeURIComponent(JSON.stringify(rest)));
}

export interface GetMobileGoalsOutput {
  canManage: boolean;
  description: string;
  meta: {
    label: string;
    tone: string;
  }[];
  summary: {
    label: string;
    value: string;
    tone: string;
  }[];
  periods: {
    period: string;
    label: string;
    count: string;
    goals: {
      id: string;
      metric: string;
      metricLabel: string;
      who: string;
      userId: string | null;
      period: string;
      pct: number;
      percent: string;
      tone: string;
      realized: string;
      target: string;
      manual: string;
      targetValue: string;
      progressValue: string;
    }[];
  }[];
  empty: {
    title: string;
    description: string;
  } | null;
  choices: {
    metrics: {
      value: string;
      label: string;
    }[];
    agents: {
      value: string;
      label: string;
    }[];
  };
  defaults: {
    metric: string;
    target: string;
    period: string;
    userId: string;
  };
  key: string | null;
  webNote: string;
}
/** Obiectivele pe care le vede cel care cere, pe luni, cu progresul calculat din datele CRM ca pe site. */
export function getMobileGoals(): Promise<GetMobileGoalsOutput> {
  return api.get<GetMobileGoalsOutput>(`/api/public/mobile/goals`);
}

export interface GetMobileHabiInput {
  propertyId?: string | null;
  leadId?: string | null;
  contactId?: string | null;
  home?: boolean;
}
export interface GetMobileHabiOutput {
  enabled: boolean;
  message: string | null;
  suggestions: {
    label: string;
    message: string;
  }[];
}
/** Habi – asistentul AI: dacă este pornit pentru agenție și sugestiile pentru ecranul din care a fost deschis. */
export function getMobileHabi(input: GetMobileHabiInput = {}): Promise<GetMobileHabiOutput> {
  return api.get<GetMobileHabiOutput>(`/api/public/mobile/habi` + "?input=" + encodeURIComponent(JSON.stringify(input)));
}

export interface GetMobileHabiConversationInput {
  id: string;
}
export interface GetMobileHabiConversationOutput {
  messages: {
    id: string;
    mine: boolean;
    content: string;
    failed?: boolean;
    stopped?: boolean;
  }[];
}
/** Mesajele unei conversații proprii cu Habi. O conversație a altcuiva nu întoarce nimic. */
export function getMobileHabiConversation(input: GetMobileHabiConversationInput): Promise<GetMobileHabiConversationOutput> {
  return api.get<GetMobileHabiConversationOutput>(`/api/public/mobile/habi/conversation` + "?input=" + encodeURIComponent(JSON.stringify(input)));
}

export interface GetMobileHabiHistoryOutput {
  conversations: {
    id: string;
    title: string;
    updatedAt: string;
  }[];
  waiting: {
    source: "crm" | "manager" | "__unknown__";
    runId: string;
    badge: string;
    title: string;
    entity: string | null;
    precondition: string | null;
    changes: {
      label: string;
      from: string | null;
      to: string;
    }[];
    assignee: string | null;
    dueAt: string | null;
    reason: string | null;
    warnings: string[];
  }[];
}
/** Conversațiile agentului cu Habi și propunerile care încă îi așteaptă aprobarea. */
export function getMobileHabiHistory(): Promise<GetMobileHabiHistoryOutput> {
  return api.get<GetMobileHabiHistoryOutput>(`/api/public/mobile/habi/history`).then((data) => _knownEnums(data, {"props":{"waiting":{"items":{"props":{"source":{"enum":["crm","manager"]}}}}}}) as GetMobileHabiHistoryOutput);
}

export interface GetMobileHabiTourOutput {
  offer: boolean;
  done: string[];
}
/** Turul cu Habi din aplicația de telefon: dacă pornește singur și ce părți au fost văzute. */
export function getMobileHabiTour(): Promise<GetMobileHabiTourOutput> {
  return api.get<GetMobileHabiTourOutput>(`/api/public/mobile/habi-tour`);
}

export interface GetMobileInboxCountsOutput {
  notifications: number;
  whatsapp: number;
  whatsappConnected: boolean;
  newLeads: number;
  oldestNewLeadAt: string | null;
  newMatches: number;
  toSign?: number;
}
/** Insignele din aplicație: notificări necitite, conversații WhatsApp necitite, lead-uri noi, potriviri noi și contracte de semnat ale agentului. */
export function getMobileInboxCounts(): Promise<GetMobileInboxCountsOutput> {
  return api.get<GetMobileInboxCountsOutput>(`/api/public/mobile/inbox-counts`);
}

export interface GetMobileLeadInput {
  id: string;
}
export interface GetMobileLeadOutput {
  id: string;
  name: string;
  phone: string | null;
  wants: string;
  source: string;
  stage:
    | "new"
    | "contacted"
    | "qualified"
    | "viewing"
    | "offer"
    | "negotiation"
    | "transaction"
    | "won"
    | "lost"
    | "__unknown__";
  createdAt: string;
  propertyId: string | null;
  propertyTitle: string | null;
  notes: {
    id: string;
    text: string;
    at: string;
  }[];
  property: {
    id: string;
    title: string;
    zone: string;
    address: string;
    deal: "sale" | "rent" | "__unknown__";
    price: number | null;
    currency: string;
    pricePlusVat?: boolean;
    rooms: number | null;
    area: number | null;
    status:
      "draft" | "active" | "reserved" | "negotiation" | "sold" | "rented" | "expired" | "archived" | "__unknown__";
    photoUrl: string | null;
    hasDescription: boolean;
  } | null;
}
/** Fișa unui lead: notițe și proprietatea de care e legat. */
export function getMobileLead(input: GetMobileLeadInput): Promise<GetMobileLeadOutput> {
  const { id, ...rest } = input;
  return api.get<GetMobileLeadOutput>(`/api/public/mobile/leads/${encodeURIComponent(String(id))}` + "?input=" + encodeURIComponent(JSON.stringify(rest))).then((data) => _knownEnums(data, {"props":{"stage":{"enum":["new","contacted","qualified","viewing","offer","negotiation","transaction","won","lost"]},"property":{"anyOf":{"object":{"props":{"deal":{"enum":["sale","rent"]},"status":{"enum":["draft","active","reserved","negotiation","sold","rented","expired","archived"]}}}}}}}) as GetMobileLeadOutput);
}

export interface GetMobileLeadAiInput {
  id: string;
}
export interface GetMobileLeadAiOutput {
  insight: {
    id: string;
    analyzedAt: string | null;
    intent: string | null;
    score: number | null;
    scoreReason: string | null;
    draft: string | null;
    hasRequest: boolean;
    requestConfirmed: boolean;
    changes: {
      field: string;
      text: string;
      evidence: string;
    }[];
  } | null;
  hasNote: boolean;
  email: string | null;
}
/** Ultima analiză AI a unui lead: scor, intenție, răspuns propus și cererea extrasă din conversație. */
export function getMobileLeadAi(input: GetMobileLeadAiInput): Promise<GetMobileLeadAiOutput> {
  const { id, ...rest } = input;
  return api.get<GetMobileLeadAiOutput>(`/api/public/mobile/leads/${encodeURIComponent(String(id))}/ai` + "?input=" + encodeURIComponent(JSON.stringify(rest)));
}

export interface GetMobileLinksOutput {
  forgotPasswordUrl: string;
  webAppUrl: string;
  privacyUrl: string;
  googleSignInUrl: string;
  studioUrl: string;
}
/** Adresele paginilor web deschise din aplicație. Fără date private. */
export function getMobileLinks(): Promise<GetMobileLinksOutput> {
  return api.get<GetMobileLinksOutput>(`/api/public/mobile/links`);
}

export interface GetMobileListingCheckInput {
  id: string;
}
export interface GetMobileListingCheckOutput {
  score: number;
  issues: {
    severity: "required" | "recommended" | "optional" | "__unknown__";
    message: string;
    field: string;
  }[];
}
/** Verificarea anunțului după regulile fixe de pe site: nota și ce e de îndreptat. Doar citiri. */
export function getMobileListingCheck(input: GetMobileListingCheckInput): Promise<GetMobileListingCheckOutput> {
  const { id, ...rest } = input;
  return api.get<GetMobileListingCheckOutput>(`/api/public/mobile/properties/${encodeURIComponent(String(id))}/check` + "?input=" + encodeURIComponent(JSON.stringify(rest))).then((data) => _knownEnums(data, {"props":{"issues":{"items":{"props":{"severity":{"enum":["required","recommended","optional"]}}}}}}) as GetMobileListingCheckOutput);
}

export interface GetMobileOwnerListingInput {
  id: string;
}
export interface GetMobileOwnerListingOutput {
  id: string;
  title: string;
  price: number | null;
  currency: string;
  priceSuffix: string;
  transactionLabel: string | null;
  propertyType: string | null;
  rooms: number | null;
  surface: number | null;
  floor: string | null;
  place: string;
  source: string;
  sourceLabel: string;
  firstSeenAt: string | null;
  isNewToday: boolean;
  photoUrl: string | null;
  photoCount: number;
  hasPhone: boolean;
  description: string | null;
  images: string[];
  pricePerM2: number | null;
  yearBuilt: number | null;
  phone: string | null;
  originalUrl: string | null;
  importedPropertyId: string | null;
  approachEnabled: boolean;
  approachCost: number;
}
/** Fișa unui anunț de la particulari: toate pozele și datele, telefonul unde sursa îl publică, linkul original și ciorna deja importată. */
export function getMobileOwnerListing(input: GetMobileOwnerListingInput): Promise<GetMobileOwnerListingOutput> {
  const { id, ...rest } = input;
  return api.get<GetMobileOwnerListingOutput>(`/api/public/mobile/owner-listings/${encodeURIComponent(String(id))}` + "?input=" + encodeURIComponent(JSON.stringify(rest)));
}

export interface GetMobileOwnerReportLinksInput {
  id: string;
}
export interface GetMobileOwnerReportLinksOutput {
  pdfUrl: string;
  text: string;
  phone: string | null;
}
/** Adresa PDF-ului unui raport și textul scurt pentru WhatsApp. */
export function getMobileOwnerReportLinks(input: GetMobileOwnerReportLinksInput): Promise<GetMobileOwnerReportLinksOutput> {
  const { id, ...rest } = input;
  return api.get<GetMobileOwnerReportLinksOutput>(`/api/public/mobile/owner-reports/${encodeURIComponent(String(id))}` + "?input=" + encodeURIComponent(JSON.stringify(rest)));
}

export interface GetMobileOwnerReportsInput {
  id: string;
}
export interface GetMobileOwnerReportsOutput {
  allowed: boolean;
  hasOwner: boolean;
  enabled: boolean;
  title: string;
  note: string;
  generate: string;
  empty: string;
  reports: {
    id: string;
    period: string;
    statusLabel: string;
    tone: "info" | "success" | "neutral" | "warning" | "__unknown__";
    detail: string | null;
    problem: string | null;
    preview: string | null;
    hasPdf: boolean;
    canSend: boolean;
  }[];
}
/** Raportul pentru proprietar: setarea și istoricul. */
export function getMobileOwnerReports(input: GetMobileOwnerReportsInput): Promise<GetMobileOwnerReportsOutput> {
  const { id, ...rest } = input;
  return api.get<GetMobileOwnerReportsOutput>(`/api/public/mobile/properties/${encodeURIComponent(String(id))}/owner-report` + "?input=" + encodeURIComponent(JSON.stringify(rest))).then((data) => _knownEnums(data, {"props":{"reports":{"items":{"props":{"tone":{"enum":["info","success","neutral","warning"]}}}}}}) as GetMobileOwnerReportsOutput);
}

export interface GetMobilePlatformAgencyInput {
  id: string;
}
export interface GetMobilePlatformAgencyOutput {
  id: string;
  name: string;
  state: {
    label: string;
    tone: string;
  };
  marks: string[];
  figures: {
    label: string;
    value: string;
  }[];
  contact: {
    name: string;
    phone: string | null;
    email: string | null;
  };
  sections: {
    title: string;
    lines: {
      label: string;
      value: string;
    }[];
  }[];
  note: string | null;
  plans: {
    value: string;
    label: string;
    detail: string;
    current: boolean;
    refusal: string | null;
    ask: {
      question: string;
      warning: string | null;
      confirm: string;
      busy: string;
    } | null;
  }[];
  terms: {
    value: string;
    label: string;
    ask: {
      question: string;
      warning: string | null;
      confirm: string;
      busy: string;
    };
  }[];
  block: {
    question: string;
    warning: string | null;
    confirm: string;
    busy: string;
  } | null;
  unblock: {
    question: string;
    warning: string | null;
    confirm: string;
    busy: string;
  } | null;
}
/** Fișa unei agenții: datele firmei, abonamentul, numărul de agenți și de anunțuri, contactul și acțiunile posibile. Doar superadmin. */
export function getMobilePlatformAgency(input: GetMobilePlatformAgencyInput): Promise<GetMobilePlatformAgencyOutput> {
  const { id, ...rest } = input;
  return api.get<GetMobilePlatformAgencyOutput>(`/api/public/mobile/platform/agencies/${encodeURIComponent(String(id))}` + "?input=" + encodeURIComponent(JSON.stringify(rest)));
}

export interface GetMobilePlatformAgencyCardInput {
  id: string;
}
export interface GetMobilePlatformAgencyCardOutput {
  id: string;
  name: string;
  marks: string[];
  team: {
    note: string;
    members: {
      id: string;
      name: string;
      role: string;
      state: {
        label: string;
        tone: string;
      };
    }[];
  };
  portals: {
    note: string;
    rows: {
      name: string;
      state: {
        label: string;
        tone: string;
      };
    }[];
  };
  activity: {
    label: string;
    when: string;
  }[];
  switches: {
    id: string;
    label: string;
    detail: string;
    on: boolean;
    ask: {
      question: string;
      warning: string | null;
      confirm: string;
      busy: string;
    } | null;
  }[];
  credits: {
    label: string;
    usage: string | null;
    value: number;
    max: number;
    save: string;
    busy: string;
  } | null;
  actions: {
    id: string;
    label: string;
    danger: boolean;
    ask: {
      question: string;
      warning: string | null;
      confirm: string;
      busy: string;
    } | null;
    refusal: string | null;
  }[];
  form: {
    title: string;
    note: string | null;
    sections: {
      title: string;
      fields: {
        key: string;
        label: string;
        value: string;
        hint: string | null;
        kind: string;
        max: number;
        choices: {
          value: string;
          label: string;
        }[];
      }[];
    }[];
    save: string;
    busy: string;
  } | null;
  deletion: {
    label: string;
    refusal: string | null;
  } | null;
  demo: {
    note: string;
    partnerId: string | null;
    partnerLabel: string | null;
  } | null;
  site: {
    label: string;
    note: string;
    url: string;
  }[];
}
/** Restul fișei unei agenții din SuperAdmin: echipa, starea portalurilor (fără date de acces), activitatea recentă, comutatoarele, creditele AI bonus, acțiunile cu întrebările lor și formularul de editare. Doar superadmin. */
export function getMobilePlatformAgencyCard(input: GetMobilePlatformAgencyCardInput): Promise<GetMobilePlatformAgencyCardOutput> {
  const { id, ...rest } = input;
  return api.get<GetMobilePlatformAgencyCardOutput>(`/api/public/mobile/platform/agencies/${encodeURIComponent(String(id))}/card` + "?input=" + encodeURIComponent(JSON.stringify(rest)));
}

export interface GetMobilePlatformCommToolInput {
  tool:
    | "mail"
    | "mail-thread"
    | "outreach"
    | "outreach-list"
    | "outreach-recipient"
    | "outreach-preview"
    | "newsletter"
    | "newsletter-item"
    | "newsletter-section"
    | "newsletter-recipients"
    | "newsletter-preview"
    | "news"
    | "news-item"
    | "blog"
    | "blog-post"
    | "blog-preview";
  id?: string;
  search?: string;
  offset?: number;
  filters?: {
    [k: string]: string | undefined;
  };
  form?: string;
}
export interface GetMobilePlatformCommToolOutput {
  tool:
    | "mail"
    | "mail-thread"
    | "outreach"
    | "outreach-list"
    | "outreach-recipient"
    | "outreach-preview"
    | "newsletter"
    | "newsletter-item"
    | "newsletter-section"
    | "newsletter-recipients"
    | "newsletter-preview"
    | "news"
    | "news-item"
    | "blog"
    | "blog-post"
    | "blog-preview"
    | "__unknown__";
  id: string | null;
  agencyId: string | null;
  title: string;
  subtitle: string | null;
  logo: {
    uri: string | null;
    initials: string;
  } | null;
  badge: {
    label: string;
    tone: string;
  } | null;
  note: string | null;
  search: {
    label: string;
    placeholder: string;
  } | null;
  filters: {
    key: string;
    label: string;
    kind: string;
    value: string;
    choices: {
      value: string;
      label: string;
    }[];
  }[];
  add: {
    label: string;
    form: string;
  } | null;
  sections: {
    title: string;
    note: string | null;
    items: {
      kind: string;
      id: string;
      label: string;
      detail: string | null;
      value: string | null;
      on: boolean;
      danger: boolean;
      mono: boolean;
      ask: {
        question: string;
        warning: string | null;
        confirm: string;
        busy: string;
        typed: string | null;
      } | null;
      refusal: string | null;
      target: string | null;
      open: {
        tool:
          | "mail"
          | "mail-thread"
          | "outreach"
          | "outreach-list"
          | "outreach-recipient"
          | "outreach-preview"
          | "newsletter"
          | "newsletter-item"
          | "newsletter-section"
          | "newsletter-recipients"
          | "newsletter-preview"
          | "news"
          | "news-item"
          | "blog"
          | "blog-post"
          | "blog-preview"
          | "__unknown__";
        id: string | null;
        agencyId: string | null;
      } | null;
      form: string | null;
    }[];
  }[];
  rows: {
    id: string;
    title: string;
    logo: {
      uri: string | null;
      initials: string;
    } | null;
    badge: {
      label: string;
      tone: string;
    } | null;
    lines: string[];
    more: {
      label: string;
      value: string;
    }[];
    open: {
      tool:
        | "mail"
        | "mail-thread"
        | "outreach"
        | "outreach-list"
        | "outreach-recipient"
        | "outreach-preview"
        | "newsletter"
        | "newsletter-item"
        | "newsletter-section"
        | "newsletter-recipients"
        | "newsletter-preview"
        | "news"
        | "news-item"
        | "blog"
        | "blog-post"
        | "blog-preview"
        | "__unknown__";
      id: string | null;
      agencyId: string | null;
    } | null;
  }[];
  next: number | null;
  empty: {
    title: string;
    description: string;
  } | null;
  site: {
    label: string;
    note: string;
    url: string;
  }[];
  form: {
    id: string;
    title: string;
    note: string | null;
    sections: {
      title: string;
      fields: {
        key: string;
        label: string;
        value: string;
        hint: string | null;
        kind: string;
        max: number;
        choices: {
          value: string;
          label: string;
        }[];
        set: boolean | null;
        when: {
          key: string;
          value: string;
        } | null;
      }[];
    }[];
    image: {
      label: string;
      hint: string;
      current: string | null;
    } | null;
    save: string;
    busy: string;
    ask: {
      question: string;
      warning: string | null;
      confirm: string;
      busy: string;
      typed: string | null;
    } | null;
    ready: boolean;
  } | null;
  html: string | null;
}
/** Un ecran al uneltelor de comunicare din SuperAdmin: „Email” (arhiva căsuței platformei, cu mesajele ca text), „Campanii email”, „Newsletter”, „Noutăți” sau „Blog”, cu rândurile, întrebările, formularul sau previzualizarea cerută. Doar superadmin. */
export function getMobilePlatformCommTool(input: GetMobilePlatformCommToolInput): Promise<GetMobilePlatformCommToolOutput> {
  return api.get<GetMobilePlatformCommToolOutput>(`/api/public/mobile/platform/comm-tools` + "?input=" + encodeURIComponent(JSON.stringify(input))).then((data) => _knownEnums(data, {"props":{"tool":{"enum":["mail","mail-thread","outreach","outreach-list","outreach-recipient","outreach-preview","newsletter","newsletter-item","newsletter-section","newsletter-recipients","newsletter-preview","news","news-item","blog","blog-post","blog-preview"]},"sections":{"items":{"props":{"items":{"items":{"props":{"open":{"anyOf":{"object":{"props":{"tool":{"enum":["mail","mail-thread","outreach","outreach-list","outreach-recipient","outreach-preview","newsletter","newsletter-item","newsletter-section","newsletter-recipients","newsletter-preview","news","news-item","blog","blog-post","blog-preview"]}}}}}}}}}}},"rows":{"items":{"props":{"open":{"anyOf":{"object":{"props":{"tool":{"enum":["mail","mail-thread","outreach","outreach-list","outreach-recipient","outreach-preview","newsletter","newsletter-item","newsletter-section","newsletter-recipients","newsletter-preview","news","news-item","blog","blog-post","blog-preview"]}}}}}}}}}}) as GetMobilePlatformCommToolOutput);
}

export interface GetMobilePlatformDeletionInput {
  kind: "user" | "organization";
  id: string;
}
export interface GetMobilePlatformDeletionOutput {
  kind: string;
  id: string;
  title: string;
  subtitle: string;
  chips: string[];
  refusal: string | null;
  hasData: boolean;
  question: string;
  choices: {
    value: string;
    label: string;
    lines: string[];
  }[];
  destinationLabel: string;
  destinations: {
    agency: string;
    users: {
      id: string;
      name: string;
      note: string | null;
    }[];
  }[];
  lastMember: string | null;
  warning: string;
  confirm: {
    delete: {
      question: string;
      warning: string | null;
      confirm: string;
      busy: string;
    };
    reassign: {
      question: string;
      warning: string | null;
      confirm: string;
      busy: string;
    };
  };
}
/** Ce s-ar șterge odată cu un utilizator sau cu o agenție: datele asignate, anunțurile de retras de pe portaluri, cine le poate prelua și de ce ștergerea nu se poate porni. Doar citire. Doar superadmin. */
export function getMobilePlatformDeletion(input: GetMobilePlatformDeletionInput): Promise<GetMobilePlatformDeletionOutput> {
  return api.get<GetMobilePlatformDeletionOutput>(`/api/public/mobile/platform/deletions` + "?input=" + encodeURIComponent(JSON.stringify(input)));
}

export interface GetMobilePlatformDeletionJobInput {
  id: string;
}
export interface GetMobilePlatformDeletionJobOutput {
  id: string;
  title: string;
  note: string;
  state: {
    label: string;
    tone: string;
  };
  line: string;
  progress: number;
  running: boolean;
  errors: string[];
  manualTitle: string;
  manual: {
    label: string;
    url: string | null;
  }[];
  done: string | null;
}
/** Mersul unei ștergeri pornite: câte proprietăți au fost lucrate, câte anunțuri au fost retrase, erorile și retragerile de făcut manual. Doar superadmin. */
export function getMobilePlatformDeletionJob(input: GetMobilePlatformDeletionJobInput): Promise<GetMobilePlatformDeletionJobOutput> {
  const { id, ...rest } = input;
  return api.get<GetMobilePlatformDeletionJobOutput>(`/api/public/mobile/platform/deletions/${encodeURIComponent(String(id))}` + "?input=" + encodeURIComponent(JSON.stringify(rest)));
}

export interface GetMobilePlatformHomeOutput {
  registrations: number | null;
  subscriptions: number | null;
  tickets: number | null;
  links: {
    agencies: string;
    users: string;
    tickets: string;
    portals: string;
    stats: string;
    web: string;
  };
}
/** Acasă pentru administratorul de platformă: cererile de înscriere și de abonament în așteptare, tichetele nerezolvate și adresele paginilor SuperAdmin. Doar superadmin. */
export function getMobilePlatformHome(): Promise<GetMobilePlatformHomeOutput> {
  return api.get<GetMobilePlatformHomeOutput>(`/api/public/mobile/platform`);
}

export interface GetMobilePlatformPortalToolInput {
  tool:
    | "agencies"
    | "agency"
    | "agency-portal"
    | "feed"
    | "feed-portal"
    | "api"
    | "api-portal"
    | "api-logs"
    | "settings"
    | "logs"
    | "immoflux";
  id?: string;
  agencyId?: string;
  search?: string;
  offset?: number;
  filters?: {
    [k: string]: string | undefined;
  };
  form?: string;
}
export interface GetMobilePlatformPortalToolOutput {
  tool:
    | "agencies"
    | "agency"
    | "agency-portal"
    | "feed"
    | "feed-portal"
    | "api"
    | "api-portal"
    | "api-logs"
    | "settings"
    | "logs"
    | "immoflux"
    | "__unknown__";
  id: string | null;
  agencyId: string | null;
  title: string;
  subtitle: string | null;
  logo: {
    uri: string | null;
    initials: string;
  } | null;
  badge: {
    label: string;
    tone: string;
  } | null;
  note: string | null;
  search: {
    label: string;
    placeholder: string;
  } | null;
  filters: {
    key: string;
    label: string;
    kind: string;
    value: string;
    choices: {
      value: string;
      label: string;
    }[];
  }[];
  add: {
    label: string;
    form: string;
  } | null;
  sections: {
    title: string;
    note: string | null;
    items: {
      kind: string;
      id: string;
      label: string;
      detail: string | null;
      value: string | null;
      on: boolean;
      danger: boolean;
      mono: boolean;
      ask: {
        question: string;
        warning: string | null;
        confirm: string;
        busy: string;
        typed: string | null;
      } | null;
      refusal: string | null;
      target: string | null;
      open: {
        tool:
          | "agencies"
          | "agency"
          | "agency-portal"
          | "feed"
          | "feed-portal"
          | "api"
          | "api-portal"
          | "api-logs"
          | "settings"
          | "logs"
          | "immoflux"
          | "__unknown__";
        id: string | null;
        agencyId: string | null;
      } | null;
      form: string | null;
    }[];
  }[];
  rows: {
    id: string;
    title: string;
    logo: {
      uri: string | null;
      initials: string;
    } | null;
    badge: {
      label: string;
      tone: string;
    } | null;
    lines: string[];
    more: {
      label: string;
      value: string;
    }[];
    open: {
      tool:
        | "agencies"
        | "agency"
        | "agency-portal"
        | "feed"
        | "feed-portal"
        | "api"
        | "api-portal"
        | "api-logs"
        | "settings"
        | "logs"
        | "immoflux"
        | "__unknown__";
      id: string | null;
      agencyId: string | null;
    } | null;
  }[];
  next: number | null;
  empty: {
    title: string;
    description: string;
  } | null;
  site: {
    label: string;
    note: string;
    url: string;
  }[];
  form: {
    id: string;
    title: string;
    note: string | null;
    sections: {
      title: string;
      fields: {
        key: string;
        label: string;
        value: string;
        hint: string | null;
        kind: string;
        max: number;
        choices: {
          value: string;
          label: string;
        }[];
        set: boolean | null;
        when: {
          key: string;
          value: string;
        } | null;
      }[];
    }[];
    image: {
      label: string;
      hint: string;
      current: string | null;
    } | null;
    save: string;
    busy: string;
  } | null;
}
/** Un ecran al uneltelor de portaluri din SuperAdmin: „Portaluri” pe agenție, „Portaluri cu feed”, „Portaluri API”, jurnalul cererilor, „Setări portaluri”, „Jurnal portaluri” sau „Importuri IMMOFLUX”, cu rândurile, întrebările și formularul cerut. Secretele salvate nu se întorc, numai dacă sunt setate. Doar superadmin. */
export function getMobilePlatformPortalTool(input: GetMobilePlatformPortalToolInput): Promise<GetMobilePlatformPortalToolOutput> {
  return api.get<GetMobilePlatformPortalToolOutput>(`/api/public/mobile/platform/portal-tools` + "?input=" + encodeURIComponent(JSON.stringify(input))).then((data) => _knownEnums(data, {"props":{"tool":{"enum":["agencies","agency","agency-portal","feed","feed-portal","api","api-portal","api-logs","settings","logs","immoflux"]},"sections":{"items":{"props":{"items":{"items":{"props":{"open":{"anyOf":{"object":{"props":{"tool":{"enum":["agencies","agency","agency-portal","feed","feed-portal","api","api-portal","api-logs","settings","logs","immoflux"]}}}}}}}}}}},"rows":{"items":{"props":{"open":{"anyOf":{"object":{"props":{"tool":{"enum":["agencies","agency","agency-portal","feed","feed-portal","api","api-portal","api-logs","settings","logs","immoflux"]}}}}}}}}}}) as GetMobilePlatformPortalToolOutput);
}

export interface GetMobilePlatformQaOutput {
  agency: {
    name: string;
    marks: string[];
    lines: {
      label: string;
      value: string;
    }[];
  } | null;
  empty: {
    title: string;
    description: string;
  } | null;
  figures: {
    label: string;
    value: string;
  }[];
  accounts: {
    name: string;
    detail: string;
    role: string;
  }[];
  accountsNote: string;
  actions: {
    id: string;
    label: string;
    danger: boolean;
    ask: {
      question: string;
      warning: string | null;
      confirm: string;
      busy: string;
    } | null;
    refusal: string | null;
    typed: string | null;
  }[];
  site: {
    label: string;
    note: string;
    url: string;
  }[];
}
/** Starea agenției QA din „Date de test”: agenția, numărătorile și conturile demo, fără parole. Doar superadmin. */
export function getMobilePlatformQa(): Promise<GetMobilePlatformQaOutput> {
  return api.get<GetMobilePlatformQaOutput>(`/api/public/mobile/platform/qa`);
}

export interface GetMobilePlatformRegistrationInput {
  id: string;
}
export interface GetMobilePlatformRegistrationOutput {
  id: string;
  agencyName: string;
  statusLabel: string;
  statusTone: "waiting" | "good" | "bad" | "quiet" | "__unknown__";
  resolved: string | null;
  anaf: {
    label: string;
    detail: string | null;
    tone: "waiting" | "good" | "bad" | "quiet" | "__unknown__";
  };
  contact: {
    name: string;
    phone: string | null;
    email: string | null;
  };
  sections: {
    title: string;
    lines: {
      label: string;
      value: string;
    }[];
  }[];
  approve: {
    question: string;
    warning: string | null;
    confirm: string;
    busy: string;
  } | null;
  reject: {
    question: string;
    warning: string | null;
    confirm: string;
    busy: string;
    reasonLabel: string;
    reasonRequired: boolean;
    reasonMax: number;
  } | null;
}
/** Detaliile unei cereri de înscriere: solicitantul, firma, starea la ANAF și ce se poate hotărî. Doar superadmin. */
export function getMobilePlatformRegistration(input: GetMobilePlatformRegistrationInput): Promise<GetMobilePlatformRegistrationOutput> {
  const { id, ...rest } = input;
  return api.get<GetMobilePlatformRegistrationOutput>(`/api/public/mobile/platform/registrations/${encodeURIComponent(String(id))}` + "?input=" + encodeURIComponent(JSON.stringify(rest))).then((data) => _knownEnums(data, {"props":{"statusTone":{"enum":["waiting","good","bad","quiet"]},"anaf":{"props":{"tone":{"enum":["waiting","good","bad","quiet"]}}}}}) as GetMobilePlatformRegistrationOutput);
}

export interface GetMobilePlatformStatsOutput {
  sections: {
    title: string;
    figures: {
      label: string;
      value: string;
      hint: string | null;
    }[];
  }[];
  partial: string | null;
}
/** Cifrele principale din „Stare agenții” și „Dashboard global”. O parte care nu se poate citi arată „–”. Doar superadmin. */
export function getMobilePlatformStats(): Promise<GetMobilePlatformStatsOutput> {
  return api.get<GetMobilePlatformStatsOutput>(`/api/public/mobile/platform/stats`);
}

export interface GetMobilePlatformSystemToolInput {
  tool:
    | "ai"
    | "ai-agencies"
    | "ai-agency"
    | "ads"
    | "music"
    | "music-item"
    | "nomenclature"
    | "calculator"
    | "deletion-requests";
  id?: string;
  search?: string;
  offset?: number;
  filters?: {
    [k: string]: string | undefined;
  };
  form?: string;
}
export interface GetMobilePlatformSystemToolOutput {
  tool:
    | "ai"
    | "ai-agencies"
    | "ai-agency"
    | "ads"
    | "music"
    | "music-item"
    | "nomenclature"
    | "calculator"
    | "deletion-requests"
    | "__unknown__";
  id: string | null;
  agencyId: string | null;
  title: string;
  subtitle: string | null;
  logo: {
    uri: string | null;
    initials: string;
  } | null;
  badge: {
    label: string;
    tone: string;
  } | null;
  note: string | null;
  search: {
    label: string;
    placeholder: string;
  } | null;
  filters: {
    key: string;
    label: string;
    kind: string;
    value: string;
    choices: {
      value: string;
      label: string;
    }[];
  }[];
  add: {
    label: string;
    form: string;
  } | null;
  sections: {
    title: string;
    note: string | null;
    items: {
      kind: string;
      id: string;
      label: string;
      detail: string | null;
      value: string | null;
      on: boolean;
      danger: boolean;
      mono: boolean;
      ask: {
        question: string;
        warning: string | null;
        confirm: string;
        busy: string;
        typed: string | null;
      } | null;
      refusal: string | null;
      target: string | null;
      open: {
        tool:
          | "ai"
          | "ai-agencies"
          | "ai-agency"
          | "ads"
          | "music"
          | "music-item"
          | "nomenclature"
          | "calculator"
          | "deletion-requests"
          | "__unknown__";
        id: string | null;
        agencyId: string | null;
      } | null;
      form: string | null;
    }[];
  }[];
  rows: {
    id: string;
    title: string;
    logo: {
      uri: string | null;
      initials: string;
    } | null;
    badge: {
      label: string;
      tone: string;
    } | null;
    lines: string[];
    more: {
      label: string;
      value: string;
    }[];
    open: {
      tool:
        | "ai"
        | "ai-agencies"
        | "ai-agency"
        | "ads"
        | "music"
        | "music-item"
        | "nomenclature"
        | "calculator"
        | "deletion-requests"
        | "__unknown__";
      id: string | null;
      agencyId: string | null;
    } | null;
  }[];
  next: number | null;
  empty: {
    title: string;
    description: string;
  } | null;
  site: {
    label: string;
    note: string;
    url: string;
  }[];
  form: {
    id: string;
    title: string;
    note: string | null;
    sections: {
      title: string;
      fields: {
        key: string;
        label: string;
        value: string;
        hint: string | null;
        kind: string;
        max: number;
        choices: {
          value: string;
          label: string;
        }[];
        set: boolean | null;
        when: {
          key: string;
          value: string;
        } | null;
      }[];
    }[];
    image: {
      label: string;
      hint: string;
      current: string | null;
    } | null;
    save: string;
    busy: string;
    ask: {
      question: string;
      warning: string | null;
      confirm: string;
      busy: string;
      typed: string | null;
    } | null;
    ready: boolean;
  } | null;
  html: string | null;
}
/** Un ecran al uneltelor de sistem din SuperAdmin: „Funcții AI” (modele, furnizor pentru text, credite, funcții pe agenție), „Reclame”, „Muzică video”, „Nomenclator localități”, tarifele din „Calculator rapid” sau cererile de ștergere a contului, cu rândurile, întrebările sau formularul cerut. Doar superadmin. */
export function getMobilePlatformSystemTool(input: GetMobilePlatformSystemToolInput): Promise<GetMobilePlatformSystemToolOutput> {
  return api.get<GetMobilePlatformSystemToolOutput>(`/api/public/mobile/platform/system-tools` + "?input=" + encodeURIComponent(JSON.stringify(input))).then((data) => _knownEnums(data, {"props":{"tool":{"enum":["ai","ai-agencies","ai-agency","ads","music","music-item","nomenclature","calculator","deletion-requests"]},"sections":{"items":{"props":{"items":{"items":{"props":{"open":{"anyOf":{"object":{"props":{"tool":{"enum":["ai","ai-agencies","ai-agency","ads","music","music-item","nomenclature","calculator","deletion-requests"]}}}}}}}}}}},"rows":{"items":{"props":{"open":{"anyOf":{"object":{"props":{"tool":{"enum":["ai","ai-agencies","ai-agency","ads","music","music-item","nomenclature","calculator","deletion-requests"]}}}}}}}}}}) as GetMobilePlatformSystemToolOutput);
}

export interface GetMobilePlatformTicketInput {
  id: string;
}
export interface GetMobilePlatformTicketOutput {
  id: string;
  subject: string;
  category: string;
  status: {
    label: string;
    tone: string;
  };
  lastMessageAt: string;
  staffReplied: boolean;
  openedBy: string;
  agency: string;
  waiting: boolean;
  createdAt: string;
  canReply: boolean;
  closedNote: string | null;
  messages: {
    id: string;
    body: string;
    at: string;
    staff: boolean;
    sender: string;
    images: string[];
  }[];
  replyMin: number;
  replyMax: number;
  statuses: {
    value: string;
    label: string;
    current: boolean;
    ask: {
      question: string;
      warning: string | null;
      confirm: string;
      busy: string;
    } | null;
  }[];
}
/** Conversația unui tichet, cu imaginile atașate ca adrese temporare și stările în care poate fi trecut. Doar superadmin. */
export function getMobilePlatformTicket(input: GetMobilePlatformTicketInput): Promise<GetMobilePlatformTicketOutput> {
  const { id, ...rest } = input;
  return api.get<GetMobilePlatformTicketOutput>(`/api/public/mobile/platform/tickets/${encodeURIComponent(String(id))}` + "?input=" + encodeURIComponent(JSON.stringify(rest)));
}

export interface GetMobilePlatformUserInput {
  id: string;
}
export interface GetMobilePlatformUserOutput {
  user: {
    id: string;
    name: string;
    email: string | null;
    role: string;
    agency: string;
    lastSignIn: string;
    state: {
      label: string;
      tone: string;
    };
    toggle: {
      active: boolean;
      label: string;
      ask: {
        question: string;
        warning: string | null;
        confirm: string;
        busy: string;
      };
    } | null;
  };
  agencyId: string | null;
  sections: {
    title: string;
    lines: {
      label: string;
      value: string;
    }[];
  }[];
  figures: {
    label: string;
    value: string;
  }[];
  switches: {
    id: string;
    label: string;
    detail: string;
    on: boolean;
    ask: {
      question: string;
      warning: string | null;
      confirm: string;
      busy: string;
    } | null;
  }[];
  access: {
    note: string;
    state: string | null;
    request: {
      question: string;
      warning: string | null;
      confirm: string;
      busy: string;
      label: string;
      reasonLabel: string;
      reasonHint: string;
      reasonMin: number;
      reasonMax: number;
    } | null;
    site: {
      label: string;
      note: string;
      url: string;
    } | null;
  } | null;
  reassign: {
    label: string;
    note: string;
    empty: string;
    colleagues: {
      id: string;
      name: string;
      ask: {
        question: string;
        warning: string | null;
        confirm: string;
        busy: string;
      };
    }[];
  } | null;
  form: {
    title: string;
    note: string | null;
    sections: {
      title: string;
      fields: {
        key: string;
        label: string;
        value: string;
        hint: string | null;
        kind: string;
        max: number;
        choices: {
          value: string;
          label: string;
        }[];
      }[];
    }[];
    save: string;
    busy: string;
  } | null;
  deletion: {
    label: string;
    refusal: string | null;
  };
  site: {
    label: string;
    note: string;
    url: string;
  }[];
}
/** Fișa unui utilizator din SuperAdmin: profilul, agenția și rolul, proprietățile asignate, securitatea, starea cererii de acces temporar, colegii care îi pot prelua datele și formularul de editare. Fără parole. Doar superadmin. */
export function getMobilePlatformUser(input: GetMobilePlatformUserInput): Promise<GetMobilePlatformUserOutput> {
  const { id, ...rest } = input;
  return api.get<GetMobilePlatformUserOutput>(`/api/public/mobile/platform/users/${encodeURIComponent(String(id))}/card` + "?input=" + encodeURIComponent(JSON.stringify(rest)));
}

export interface GetMobilePortalBulkActivityInput {
  since?: string;
  /**
   * @maxItems 50
   */
  jobIds?: string[];
}
export interface GetMobilePortalBulkActivityOutput {
  latest: string | null;
  active: boolean;
  note: string | null;
  actions: {
    enabled: boolean;
    title: string;
    line: string;
    active: boolean;
    total: number;
    finished: number;
    failed: number;
    portals: {
      id: string;
      line: string;
      bad: boolean;
      reasons: string[];
    }[];
  }[];
  listings: {
    id: string;
    title: string;
    lines: {
      portal: string;
      text: string;
      tone: "good" | "waiting" | "bad" | "quiet" | "__unknown__";
    }[];
  }[];
}
/** Progresul publicărilor și retragerilor în grup pornite de utilizator și, pentru loturile date, rezultatul pe fiecare anunț. */
export function getMobilePortalBulkActivity(input: GetMobilePortalBulkActivityInput = {}): Promise<GetMobilePortalBulkActivityOutput> {
  return api.get<GetMobilePortalBulkActivityOutput>(`/api/public/mobile/portal-bulk` + "?input=" + encodeURIComponent(JSON.stringify(input))).then((data) => _knownEnums(data, {"props":{"listings":{"items":{"props":{"lines":{"items":{"props":{"tone":{"enum":["good","waiting","bad","quiet"]}}}}}}}}}) as GetMobilePortalBulkActivityOutput);
}

export interface GetMobilePortalBulkStateInput {
  /**
   * @minItems 1
   * @maxItems 1000
   */
  propertyIds: string[];
  enabled: boolean;
}
export interface GetMobilePortalBulkStateOutput {
  title: string;
  description: string;
  portals: {
    id: string;
    name: string;
    logos: string[];
    selectable: boolean;
    change: number;
    line: string;
    ineligible: string | null;
    slots: string | null;
    exceeded: string | null;
    promotion: boolean;
  }[];
  blocked: {
    title: string;
    messages: string[];
  } | null;
  warning: string | null;
  promoteLabel: string;
}
/** Numerele ferestrei de grup pentru anunțurile alese: ce se schimbă pe fiecare portal, ce este deja făcut și ce se omite. Nu schimbă nimic. */
export function getMobilePortalBulkState(input: GetMobilePortalBulkStateInput): Promise<GetMobilePortalBulkStateOutput> {
  return api.post<GetMobilePortalBulkStateOutput>(`/api/public/mobile/portal-bulk/state`, input);
}

export interface GetMobileProfileOutput {
  userId: string;
  name: string;
  email: string | null;
  agencyName: string | null;
  isAdmin: boolean;
  isPlatformAdmin?: boolean;
  hasAgency?: boolean;
  canSwitchWorkspace?: boolean;
  workspace?: "agency" | "platform" | "__unknown__";
  habi?: {
    m: string;
    c: string;
    f: string;
    asked: boolean;
    name?: string;
  };
}
/** Agentul autentificat și agenția lui. */
export function getMobileProfile(): Promise<GetMobileProfileOutput> {
  return api.get<GetMobileProfileOutput>(`/api/public/mobile/me`).then((data) => _knownEnums(data, {"props":{"workspace":{"enum":["agency","platform"]}}}) as GetMobileProfileOutput);
}

export interface GetMobilePropertyInput {
  id: string;
}
export interface GetMobilePropertyOutput {
  id: string;
  title: string;
  zone: string;
  address: string;
  deal: "sale" | "rent" | "__unknown__";
  price: number | null;
  currency: string;
  pricePlusVat?: boolean;
  rooms: number | null;
  area: number | null;
  status: "draft" | "active" | "reserved" | "negotiation" | "sold" | "rented" | "expired" | "archived" | "__unknown__";
  photoUrl: string | null;
  hasDescription: boolean;
  reference: string | null;
  floor: string | null;
  year: number | null;
  description: string;
  photoUrls: string[];
  owner: {
    name: string;
    phone: string | null;
  } | null;
  portals: string[];
}
/** Fișa unei proprietăți: poze, proprietar și portalurile pe care e publicată. */
export function getMobileProperty(input: GetMobilePropertyInput): Promise<GetMobilePropertyOutput> {
  const { id, ...rest } = input;
  return api.get<GetMobilePropertyOutput>(`/api/public/mobile/properties/${encodeURIComponent(String(id))}` + "?input=" + encodeURIComponent(JSON.stringify(rest))).then((data) => _knownEnums(data, {"props":{"deal":{"enum":["sale","rent"]},"status":{"enum":["draft","active","reserved","negotiation","sold","rented","expired","archived"]}}}) as GetMobilePropertyOutput);
}

export interface GetMobilePropertyActionsInput {
  id: string;
}
export interface GetMobilePropertyActionsOutput {
  offer: {
    reason: string | null;
  };
  collaborator: {
    reason: string | null;
  };
  clone: boolean;
  archive: {
    can: boolean;
    archived: boolean;
  };
  remove: {
    can: boolean;
    question: string;
    text: string;
    confirm: string;
  };
  agent: {
    name: string | null;
    canChange: boolean;
  };
  documents: number | null;
  ownerReport: boolean;
  promotion: boolean;
}
/** Ce acțiuni are cel conectat în fișa proprietății, cu regulile site-ului. */
export function getMobilePropertyActions(input: GetMobilePropertyActionsInput): Promise<GetMobilePropertyActionsOutput> {
  const { id, ...rest } = input;
  return api.get<GetMobilePropertyActionsOutput>(`/api/public/mobile/properties/${encodeURIComponent(String(id))}/actions` + "?input=" + encodeURIComponent(JSON.stringify(rest)));
}

export interface GetMobilePropertyAgentsInput {
  id: string;
}
export interface GetMobilePropertyAgentsOutput {
  current: {
    id: string;
    name: string;
  } | null;
  agents: {
    id: string;
    name: string;
  }[];
  label: string;
  note: string;
  confirm: string;
}
/** Agentul responsabil și colegii activi către care poate fi mutat anunțul; doar pentru administrator. */
export function getMobilePropertyAgents(input: GetMobilePropertyAgentsInput): Promise<GetMobilePropertyAgentsOutput> {
  const { id, ...rest } = input;
  return api.get<GetMobilePropertyAgentsOutput>(`/api/public/mobile/properties/${encodeURIComponent(String(id))}/agent` + "?input=" + encodeURIComponent(JSON.stringify(rest)));
}

export interface GetMobilePropertyArchiveInput {
  id: string;
}
export interface GetMobilePropertyArchiveOutput {
  archived: boolean;
  canArchive: boolean;
  title: string;
  note: string;
  blocked: string | null;
  blockers: {
    id: string;
    name: string;
    status: string;
    blocks: boolean;
  }[];
}
/** Dacă proprietatea se poate arhiva și ce o blochează. */
export function getMobilePropertyArchive(input: GetMobilePropertyArchiveInput): Promise<GetMobilePropertyArchiveOutput> {
  const { id, ...rest } = input;
  return api.get<GetMobilePropertyArchiveOutput>(`/api/public/mobile/properties/${encodeURIComponent(String(id))}/archive` + "?input=" + encodeURIComponent(JSON.stringify(rest)));
}

export interface GetMobilePropertyFormInput {
  id: string;
}
export interface GetMobilePropertyFormOutput {
  title: string;
  propertyType: string;
  forSale: boolean;
  forRent: boolean;
  salePrice: number | null;
  saleCurrency: string;
  rentPrice: number | null;
  rentCurrency: string;
  pricePlusVat?: boolean;
  rooms: number | null;
  bathrooms: number | null;
  usableSurface: number | null;
  landSurface: number | null;
  floorLabel: string | null;
  floor: number | null;
  buildingFloors: number | null;
  buildYear: number | null;
  locality: {
    name: string;
    county: string;
    sirutaCode: number | null;
    uatSirutaCode: number | null;
    countySirutaCode: number | null;
  } | null;
  district: string;
  address: string;
  description: string;
  internalNotes: string;
  ownerContactId: string | null;
  commission: string;
  landType: string | null;
  streetFrontage: number | null;
  streetSurface: string | null;
  id: string;
  status: "draft" | "active" | "reserved" | "negotiation" | "sold" | "rented" | "expired" | "archived" | "__unknown__";
  reference: string | null;
  ownerName: string | null;
  missing: string | null;
}
/** Valorile curente ale formularului unei proprietăți și ce mai lipsește pentru publicare. */
export function getMobilePropertyForm(input: GetMobilePropertyFormInput): Promise<GetMobilePropertyFormOutput> {
  const { id, ...rest } = input;
  return api.get<GetMobilePropertyFormOutput>(`/api/public/mobile/properties/${encodeURIComponent(String(id))}/form` + "?input=" + encodeURIComponent(JSON.stringify(rest))).then((data) => _knownEnums(data, {"props":{"status":{"enum":["draft","active","reserved","negotiation","sold","rented","expired","archived"]}}}) as GetMobilePropertyFormOutput);
}

export interface GetMobilePropertyGooglePostInput {
  id: string;
}
export interface GetMobilePropertyGooglePostOutput {
  google: {
    title: string;
    text: string;
    profile: string | null;
    reason: string | null;
    state: string;
    stateNote: string | null;
    postedLine: string | null;
    url: string | null;
    posted: boolean;
    draft: {
      text: string;
      cta: string;
      imageId: string | null;
    };
    max: number;
    ctas: {
      id: string;
      label: string;
      hint: string;
    }[];
    actions: {
      publish: string;
      confirm: string;
      warning: string;
      remove: string | null;
      removeQuestion: string;
    };
  } | null;
}
/** Cardul „Google” al proprietății; `google: null` când funcția este oprită pentru agenție. */
export function getMobilePropertyGooglePost(input: GetMobilePropertyGooglePostInput): Promise<GetMobilePropertyGooglePostOutput> {
  const { id, ...rest } = input;
  return api.get<GetMobilePropertyGooglePostOutput>(`/api/public/mobile/properties/${encodeURIComponent(String(id))}/promotion/google` + "?input=" + encodeURIComponent(JSON.stringify(rest)));
}

export interface GetMobilePropertyOfferInput {
  id: string;
  kind: "client" | "collaborator";
  q?: string;
}
export interface GetMobilePropertyOfferOutput {
  title: string;
  reason: string | null;
  note: string | null;
  needsLink: boolean;
  code: string | null;
  link: string | null;
  message: string;
  handoff: string;
  channels: {
    id: "whatsapp" | "email" | "sms" | "copy" | "__unknown__";
    label: string;
  }[];
  recipients: {
    key: string;
    name: string;
    detail: string;
    phone: string | null;
    email: string | null;
    contactId: string | null;
    leadId: string | null;
    agentId: string | null;
    message: string;
  }[];
}
/** Oferta pregătită pentru un client sau pentru un colaborator: motivul pentru care nu se poate trimite, mesajul, linkul și destinatarii găsiți. */
export function getMobilePropertyOffer(input: GetMobilePropertyOfferInput): Promise<GetMobilePropertyOfferOutput> {
  const { id, ...rest } = input;
  return api.get<GetMobilePropertyOfferOutput>(`/api/public/mobile/properties/${encodeURIComponent(String(id))}/offer` + "?input=" + encodeURIComponent(JSON.stringify(rest))).then((data) => _knownEnums(data, {"props":{"channels":{"items":{"props":{"id":{"enum":["whatsapp","email","sms","copy"]}}}}}}) as GetMobilePropertyOfferOutput);
}

export interface GetMobilePropertyPortalsInput {
  id: string;
}
export interface GetMobilePropertyPortalsOutput {
  extras: {
    id: string;
    name: string;
    logos: string[];
    selected: boolean;
    state:
      | "not_configured"
      | "coming_soon"
      | "not_selected"
      | "selected"
      | "syncing"
      | "needs_packet"
      | "published"
      | "in_feed"
      | "error"
      | "expired"
      | "withdrawn"
      | "__unknown__";
    stateLabel: string;
    stateTone: "published" | "pending" | "error" | "inactive" | "__unknown__";
    configured: boolean;
    error: string | null;
    warning: string | null;
    publicUrl: string | null;
    missing: string[];
    scheduled: boolean;
    lock: string | null;
    slots: string | null;
    schedule?: {
      at: string;
      label: string;
      date: string;
      time: string;
    } | null;
    canSchedule?: boolean;
    canManageSchedule?: boolean;
    resend?: string | null;
    initials: string | null;
    note: string | null;
  }[];
  portals: {
    id: string;
    name: string;
    logos: string[];
    selected: boolean;
    state:
      | "not_configured"
      | "coming_soon"
      | "not_selected"
      | "selected"
      | "syncing"
      | "needs_packet"
      | "published"
      | "in_feed"
      | "error"
      | "expired"
      | "withdrawn"
      | "__unknown__";
    stateLabel: string;
    stateTone: "published" | "pending" | "error" | "inactive" | "__unknown__";
    configured: boolean;
    error: string | null;
    warning: string | null;
    publicUrl: string | null;
    missing: string[];
    scheduled: boolean;
    lock: string | null;
    slots: string | null;
    schedule?: {
      at: string;
      label: string;
      date: string;
      time: string;
    } | null;
    canSchedule?: boolean;
    canManageSchedule?: boolean;
    resend?: string | null;
  }[];
  blocked: string | null;
  missing: string | null;
  scheduling?: {
    button: string;
    note: string;
    save: string;
    change: string;
    publishNow: string;
    cancel: string;
    date: string;
    time: string;
    minDate: string;
    maxDate: string;
  };
  storiaRenew?: {
    label: string;
    value: boolean;
    note: string;
    reset: string | null;
  } | null;
}
/** Portalurile activate ale agenției, cu starea anunțului pe fiecare și ce lipsește pentru publicare. */
export function getMobilePropertyPortals(input: GetMobilePropertyPortalsInput): Promise<GetMobilePropertyPortalsOutput> {
  const { id, ...rest } = input;
  return api.get<GetMobilePropertyPortalsOutput>(`/api/public/mobile/properties/${encodeURIComponent(String(id))}/portals` + "?input=" + encodeURIComponent(JSON.stringify(rest))).then((data) => _knownEnums(data, {"props":{"extras":{"items":{"props":{"state":{"enum":["not_configured","coming_soon","not_selected","selected","syncing","needs_packet","published","in_feed","error","expired","withdrawn"]},"stateTone":{"enum":["published","pending","error","inactive"]}}}},"portals":{"items":{"props":{"state":{"enum":["not_configured","coming_soon","not_selected","selected","syncing","needs_packet","published","in_feed","error","expired","withdrawn"]},"stateTone":{"enum":["published","pending","error","inactive"]}}}}}}) as GetMobilePropertyPortalsOutput);
}

export interface GetMobilePropertyPortalStatsInput {
  id: string;
}
export interface GetMobilePropertyPortalStatsOutput {
  period: string;
  empty: string;
  portals: {
    id: string;
    name: string;
    figures: {
      label: string;
      value: number;
    }[];
  }[];
}
/** Vizualizări, contacte și favorite pe portaluri în ultimele 30 de zile. */
export function getMobilePropertyPortalStats(input: GetMobilePropertyPortalStatsInput): Promise<GetMobilePropertyPortalStatsOutput> {
  const { id, ...rest } = input;
  return api.get<GetMobilePropertyPortalStatsOutput>(`/api/public/mobile/properties/${encodeURIComponent(String(id))}/portal-stats` + "?input=" + encodeURIComponent(JSON.stringify(rest)));
}

export interface GetMobilePropertyPromotionInput {
  id: string;
}
export interface GetMobilePropertyPromotionOutput {
  agencyName: string;
  offerLink: string | null;
  notPublic: string | null;
  intro: string;
  networks: {
    id: string;
    label: string;
    limit: number;
    text: string;
    hashtags: string[];
    overLimit: string;
  }[];
  photos: {
    id: string;
    url: string;
  }[];
  defaultPhotoIds: string[];
  maxPhotos: number;
  noPhotos: string;
  copied: string;
  rewrite: string | null;
  facebook: {
    title: string;
    text: string;
    action: string;
    pages: {
      id: string;
      name: string;
    }[];
    defaultPageId: string | null;
    reason: string | null;
    note: string | null;
    lastPost: {
      line: string;
      url: string | null;
    } | null;
    kinds: {
      id: string;
      label: string;
    }[];
    maxPhotos: number;
    linkNote: string;
    sheet: {
      title: string;
      warning: string;
      confirm: string;
    };
  };
  instagram: {
    title: string;
    text: string;
    action: string;
    accounts: {
      id: string;
      name: string;
    }[];
    reason: string | null;
    note: string | null;
    lastPost: {
      line: string;
      url: string | null;
    } | null;
    kinds: {
      id: string;
      label: string;
      needs: string;
    }[];
    ratios: {
      id: string;
      label: string;
    }[];
    albumMin: number;
    albumMax: number;
    albumHint: string;
    photoHint: string;
    caption: string;
    captionMax: number;
    hashtagsMax: number;
    captionNote: string;
    sheet: {
      title: string;
      warning: string;
      confirm: string;
    };
  };
  catalog: string;
  poster: {
    pageUrl: string;
    listing: {
      title: string;
      location: string;
      rooms: number | null;
      surface: number | null;
      floor: string | null;
      forSale: boolean;
      forRent: boolean;
      salePrice: number | null;
      rentPrice: number | null;
      saleCurrency: string;
      rentCurrency: string;
      phone: string | null;
      agentName: string | null;
    };
    photos: string[];
    logoUrl: string | null;
    avatarUrl: string | null;
    settings: {
      template: string;
      format: string;
      labelOn: boolean;
      overtitleOn: boolean;
      locationOn: boolean;
      priceOn: boolean;
      titleScale: number;
      detailsOn: boolean;
      agentOn: boolean;
      bigPhotoOn: boolean;
      stampOn: boolean;
      stamp: string;
      logoOn: boolean;
      accent: string;
      background: string;
      text: string;
      logoBackground: string;
      transaction: string;
      photoIndex: number;
      labelText: string;
      overtitleText: string;
      title: string;
      locationText: string;
      priceText: string;
      oldPriceOn: boolean;
      oldPriceText: string;
      viewingDateOn: boolean;
      viewingDate: string;
      viewingTimeOn: boolean;
      viewingTime: string;
    };
    templates: {
      id: string;
      label: string;
    }[];
    formats: {
      id: string;
      label: string;
      width: number;
      height: number;
    }[];
    stamps: {
      id: string;
      label: string;
    }[];
    options: {
      key: string;
      label: string;
      help: string | null;
      disabled: boolean;
    }[];
    transactions: {
      id: string;
      label: string;
      labelText: string;
      priceText: string;
    }[];
    empty: string | null;
  };
}
/** Fila „Promovare”: textele pe rețele, fotografiile publicabile, paginile conectate, ultima postare și datele posterului. */
export function getMobilePropertyPromotion(input: GetMobilePropertyPromotionInput): Promise<GetMobilePropertyPromotionOutput> {
  const { id, ...rest } = input;
  return api.get<GetMobilePropertyPromotionOutput>(`/api/public/mobile/properties/${encodeURIComponent(String(id))}/promotion` + "?input=" + encodeURIComponent(JSON.stringify(rest)));
}

export interface GetMobilePropertyTextsInput {
  id: string;
}
export interface GetMobilePropertyTextsOutput {
  id: string;
  title: string;
  description: string;
}
/** Titlul și descrierea salvate ale unei proprietăți. */
export function getMobilePropertyTexts(input: GetMobilePropertyTextsInput): Promise<GetMobilePropertyTextsOutput> {
  const { id, ...rest } = input;
  return api.get<GetMobilePropertyTextsOutput>(`/api/public/mobile/properties/${encodeURIComponent(String(id))}/texts` + "?input=" + encodeURIComponent(JSON.stringify(rest)));
}

export interface GetMobileReportsInput {
  period?: "month" | "3months" | "6months" | "year" | "custom";
  from?: string | "";
  to?: string | "";
  agentId?: string;
  source?: string;
  txKind?: string;
}
export interface GetMobileReportsOutput {
  period: string;
  periods: {
    value: string;
    label: string;
  }[];
  from: string;
  to: string;
  agentId: string;
  source: string;
  txKind: string;
  range: string;
  choices: {
    agents: {
      value: string;
      label: string;
    }[];
    sources: {
      value: string;
      label: string;
    }[];
    kinds: {
      value: string;
      label: string;
    }[];
  };
  kpis: {
    label: string;
    value: string;
    hint: string;
    tone: string;
  }[];
  charts: {
    title: string;
    rows: {
      label: string;
      value: string;
      share: number;
    }[];
    empty: string | null;
  }[];
  weeks: {
    title: string;
    series: string[];
    rows: {
      label: string;
      values: number[];
      total: string;
      share: number;
    }[];
    empty: string | null;
  };
  agents: {
    title: string;
    note: string;
    columns: string[];
    rows: {
      id: string;
      name: string;
      values: number[];
    }[];
    empty: string | null;
  };
  webNote: string;
}
/** Rapoarte → Rezumat: aceleași perioade, filtre și cifre ca pe site, din datele pe care le vede cel care cere. */
export function getMobileReports(input: GetMobileReportsInput = {}): Promise<GetMobileReportsOutput> {
  return api.get<GetMobileReportsOutput>(`/api/public/mobile/reports` + "?input=" + encodeURIComponent(JSON.stringify(input)));
}

export interface GetMobileRepublishInput {
  scope?: "mine" | "all";
  batchId?: string;
}
export interface GetMobileRepublishOutput {
  title: string;
  description: string;
  feeds: string;
  scope: "mine" | "all" | "__unknown__";
  scopes: {
    id: "mine" | "all" | "__unknown__";
    label: string;
  }[];
  summary: string;
  developments: string | null;
  lines: {
    id: string;
    name: string;
    value: string;
  }[];
  blocked: string | null;
  canStart: boolean;
  startLabel: string;
  activeBatchId: string | null;
  batch: {
    id: string;
    done: boolean;
    title: string;
    stalled: string | null;
    summary: string;
    developments: string | null;
    sections: {
      title: string;
      bad: boolean;
      lines: string[];
    }[];
    canStop: string | null;
    again: string | null;
  } | null;
}
/** Ce ar retrimite „Republică anunțurile” și, când rulează sau s-a terminat o republicare, progresul ei. */
export function getMobileRepublish(input: GetMobileRepublishInput = {}): Promise<GetMobileRepublishOutput> {
  return api.get<GetMobileRepublishOutput>(`/api/public/mobile/portal-republish` + "?input=" + encodeURIComponent(JSON.stringify(input))).then((data) => _knownEnums(data, {"props":{"scope":{"enum":["mine","all"]},"scopes":{"items":{"props":{"id":{"enum":["mine","all"]}}}}}}) as GetMobileRepublishOutput);
}

export interface GetMobileRequestInput {
  id: string;
}
export interface GetMobileRequestOutput {
  id: string;
  title: string;
  kind: "buy" | "rent" | "invest" | "__unknown__";
  propertyType: string | null;
  budgetMin: number | null;
  budgetMax: number | null;
  currency: string;
  cities: string[];
  areas: string[];
  roomsMin: number | null;
  roomsMax: number | null;
  status: string;
  priority: string;
  contact: {
    id: string;
    name: string;
    phone: string | null;
  } | null;
  createdAt: string;
  surfaceMin: number | null;
  floorPreference: string | null;
  furnished: boolean;
  wantsParking: boolean;
  wantsBalcony: boolean;
  features: string[];
  term: string | null;
  source: string | null;
  notes: string;
}
/** Fișa unei cereri. */
export function getMobileRequest(input: GetMobileRequestInput): Promise<GetMobileRequestOutput> {
  const { id, ...rest } = input;
  return api.get<GetMobileRequestOutput>(`/api/public/mobile/requests/${encodeURIComponent(String(id))}` + "?input=" + encodeURIComponent(JSON.stringify(rest))).then((data) => _knownEnums(data, {"props":{"kind":{"enum":["buy","rent","invest"]}}}) as GetMobileRequestOutput);
}

export interface GetMobileReservationFormInput {
  propertyId?: string;
  leadId?: string;
  /**
   * @maxItems 20
   */
  knows?: string[];
}
export interface GetMobileReservationFormOutput {
  kind: string;
  label: string;
  filter: {
    value: string;
    label: string;
  };
  templates: {
    id: string;
    name: string;
  }[];
  note: string | null;
  steps: {
    title: string;
    sections: {
      key: string;
      title: string;
      fields: {
        field: string;
        type: string;
        label: string;
        options: {
          value: string;
          label: string;
        }[];
        placeholder: string | null;
        maxLength: number | null;
        shownWhen: {
          field: string;
          values: string[];
        } | null;
      }[];
    }[];
  }[];
  defaults: {
    stage: string;
    completionDate: string;
    address: string;
    apartment: string;
    staircase: string;
    floor: string;
    rooms: string;
    landBook: string;
    landBookNumber: string;
    cadastralNumber: string;
    uat: string;
    parking: string;
    parkingNumber: string;
    landShare: string;
    roadShare: string;
    roadShareValue: string;
    roadCadastralNumber: string;
    priceEur: string;
    vat: string;
    vatRate: string;
    payment: string;
    creditEur: string;
    reservationEur: string;
    reservationMethod: string;
    omitBankAccount?: string;
    notary: string;
    deedDate: string;
    buyerCommission: string;
    locality: string;
  };
  buyer: {
    label: string;
    title: string;
    linkable: boolean;
    second: {
      add: string;
      drop: string;
      title: string;
      label: string;
      linkable: boolean;
    } | null;
  };
  docType: {
    label: string;
    options: {
      value: string;
      label: string;
    }[];
  };
  today: string;
  start: {
    id: string;
    label: string;
    fill: {
      [k: string]: string | undefined;
    };
  } | null;
}
/** Formularul „Contract de rezervare”: șabloanele, pașii cu secțiunile, opțiunile și valorile implicite de pe site; cu o proprietate sau un lead, ce completează proprietatea vine completat. */
export function getMobileReservationForm(input: GetMobileReservationFormInput = {}): Promise<GetMobileReservationFormOutput> {
  return api.get<GetMobileReservationFormOutput>(`/api/public/mobile/reservation-form` + "?input=" + encodeURIComponent(JSON.stringify(input)));
}

export interface GetMobileStudioOutput {
  enabled: boolean;
  message: string | null;
  configured: boolean;
  configuredNote: string | null;
  description: string;
  note: string;
  webNote: string;
  credits: {
    used: number;
    limit: number;
    remaining: number;
    line: string;
  } | null;
  kinds: {
    kind: string;
    label: string;
    hint: string;
    placeholder: string;
    promptLabel: string;
    needsPhoto: boolean;
    cost: number;
    button: string;
  }[];
  items: {
    id: string;
    kind: string;
    kindLabel: string;
    video: boolean;
    prompt: string;
    running: boolean;
    done: boolean;
    statusLabel: string;
    tone: string;
    error: string | null;
    date: string;
    mine: boolean;
    canDelete: boolean;
    outputUrl: string | null;
    sourceUrl: string | null;
    compare: boolean;
  }[];
}
/** Studio AI: operațiile cu indicațiile și costul lor, creditele rămase și rezultatele agenției, cu regulile de pe site. */
export function getMobileStudio(): Promise<GetMobileStudioOutput> {
  return api.get<GetMobileStudioOutput>(`/api/public/mobile/studio`);
}

export interface GetMobileTeamOutput {
  planLine: string;
  seatsLine: string;
  seatsBadge: {
    label: string;
    tone: string;
  };
  seatShare: number | null;
  stats: {
    label: string;
    value: string;
    tone: string;
  }[];
  canInvite: boolean;
  upgradeHint: string | null;
  inviteNote: string;
  filters: {
    key: string;
    label: string;
    count: number;
  }[];
  members: {
    id: string;
    name: string;
    subtitle: string;
    email: string | null;
    phone: string | null;
    active: boolean;
    self: boolean;
    badges: {
      label: string;
      tone: string;
    }[];
    filters: string[];
  }[];
  empty: string;
  emptyFilter: string;
  webNote: string;
}
/** Agenții agenției, cu rol, stare, contact și locurile din plan; doar pentru administratorul agenției, ca pe site. */
export function getMobileTeam(): Promise<GetMobileTeamOutput> {
  return api.get<GetMobileTeamOutput>(`/api/public/mobile/team`);
}

export interface GetMobileTeamMemberInput {
  id: string;
}
export interface GetMobileTeamMemberOutput {
  id: string;
  name: string;
  subtitle: string;
  email: string | null;
  phone: string | null;
  active: boolean;
  self: boolean;
  badges: {
    label: string;
    tone: string;
  }[];
  filters: string[];
  since: string;
  numbers: {
    label: string;
    value: string;
  }[];
  action: {
    activate: boolean;
    label: string;
    question: string;
    warning: string;
    confirm: string;
    busy: string;
  } | null;
  actionNote: string | null;
  webNote: string;
}
/** Fișa unui agent din agenția celui care cere: date, numerele portofoliului și acțiunea permisă; doar pentru administrator. */
export function getMobileTeamMember(input: GetMobileTeamMemberInput): Promise<GetMobileTeamMemberOutput> {
  const { id, ...rest } = input;
  return api.get<GetMobileTeamMemberOutput>(`/api/public/mobile/team/${encodeURIComponent(String(id))}` + "?input=" + encodeURIComponent(JSON.stringify(rest)));
}

export interface GetMobileTicketInput {
  id: string;
}
export interface GetMobileTicketOutput {
  id: string;
  subject: string;
  category: string;
  status: {
    label: string;
    tone: string;
  };
  lastMessageAt: string;
  staffReplied: boolean;
  openedBy: string;
  createdAt: string;
  canReply: boolean;
  closedNote: string | null;
  messages: {
    id: string;
    body: string;
    at: string;
    staff: boolean;
    sender: string;
    images: string[];
  }[];
  limits: {
    subjectMin: number;
    subjectMax: number;
    bodyMin: number;
    bodyMax: number;
    replyMin: number;
    images: number;
    imageBytes: number;
    imageNote: string;
  };
}
/** Discuția unui tichet pe care cel care cere îl poate vedea, cu starea lui și imaginile atașate ca adrese temporare. */
export function getMobileTicket(input: GetMobileTicketInput): Promise<GetMobileTicketOutput> {
  const { id, ...rest } = input;
  return api.get<GetMobileTicketOutput>(`/api/public/mobile/tickets/${encodeURIComponent(String(id))}` + "?input=" + encodeURIComponent(JSON.stringify(rest)));
}

export interface GetMobileTicketsOutput {
  description: string;
  tickets: {
    id: string;
    subject: string;
    category: string;
    status: {
      label: string;
      tone: string;
    };
    lastMessageAt: string;
    staffReplied: boolean;
    openedBy: string;
  }[];
  categories: {
    value: string;
    label: string;
  }[];
  limits: {
    subjectMin: number;
    subjectMax: number;
    bodyMin: number;
    bodyMax: number;
    replyMin: number;
    images: number;
    imageBytes: number;
    imageNote: string;
  };
  empty: {
    title: string;
    description: string;
  };
}
/** Tichetele de suport pe care le vede cel care cere: ale lui, iar administratorul pe ale agenției, ca pe site. */
export function getMobileTickets(): Promise<GetMobileTicketsOutput> {
  return api.get<GetMobileTicketsOutput>(`/api/public/mobile/tickets`);
}

export interface GetMobileWhatsappInboxOutput {
  connected: boolean;
  viaQr: boolean;
  conversations: {
    phone: string;
    name: string;
    waName: string | null;
    contactId: string | null;
    leadId: string | null;
    lastAt: string | null;
    unread: number;
    lastText: string;
    lastMine: boolean;
    lastStatus: "pending" | "sent" | "delivered" | "read" | "failed" | "__unknown__";
  }[];
}
/** Conversațiile WhatsApp ale agentului (doar ale lui), cu numele din CRM și numărul de necitite. */
export function getMobileWhatsappInbox(): Promise<GetMobileWhatsappInboxOutput> {
  return api.get<GetMobileWhatsappInboxOutput>(`/api/public/mobile/whatsapp`).then((data) => _knownEnums(data, {"props":{"conversations":{"items":{"props":{"lastStatus":{"enum":["pending","sent","delivered","read","failed"]}}}}}}) as GetMobileWhatsappInboxOutput);
}

export interface GetMobileWhatsappThreadInput {
  contactId?: string;
  leadId?: string;
  phone?: string;
}
export interface GetMobileWhatsappThreadOutput {
  connected: boolean;
  viaQr: boolean;
  phone: string | null;
  unread: number;
  canWrite: boolean;
  notice: string | null;
  messages: {
    id: string;
    mine: boolean;
    text: string;
    template: string | null;
    fromPhone: boolean;
    status: "pending" | "sent" | "delivered" | "read" | "failed" | "__unknown__";
    at: string | null;
    error: string | null;
  }[];
}
/** Conversația WhatsApp a agentului cu un client: după contact, lead sau număr. */
export function getMobileWhatsappThread(input: GetMobileWhatsappThreadInput = {}): Promise<GetMobileWhatsappThreadOutput> {
  return api.get<GetMobileWhatsappThreadOutput>(`/api/public/mobile/whatsapp/thread` + "?input=" + encodeURIComponent(JSON.stringify(input))).then((data) => _knownEnums(data, {"props":{"messages":{"items":{"props":{"status":{"enum":["pending","sent","delivered","read","failed"]}}}}}}) as GetMobileWhatsappThreadOutput);
}

export interface ImportMobileCollaborationOfferInput {
  id: string;
  confirm: boolean;
}
export interface ImportMobileCollaborationOfferOutput {
  propertyId: string;
  reference: string | null;
  importedByName: string;
  importedByMe: boolean;
  importedAt: string;
  canOpen: boolean;
  created: boolean;
  photos: number;
}
/** Importă oferta în portofoliul agentului, după confirmare; un import deja făcut de agenție întoarce anunțul existent. */
export function importMobileCollaborationOffer(input: ImportMobileCollaborationOfferInput): Promise<ImportMobileCollaborationOfferOutput> {
  const { id, ...rest } = input;
  return api.post<ImportMobileCollaborationOfferOutput>(`/api/public/mobile/collaboration/offers/${encodeURIComponent(String(id))}/import`, rest);
}

export interface ImportMobileOwnerListingInput {
  id: string;
  consent: boolean;
}
export interface ImportMobileOwnerListingOutput {
  propertyId: string;
  created: boolean;
  skippedPhotos: number;
}
/** Importă anunțul în portofoliu ca ciornă, doar cu acordul proprietarului confirmat; un anunț deja importat întoarce ciorna existentă. */
export function importMobileOwnerListing(input: ImportMobileOwnerListingInput): Promise<ImportMobileOwnerListingOutput> {
  const { id, ...rest } = input;
  return api.post<ImportMobileOwnerListingOutput>(`/api/public/mobile/owner-listings/${encodeURIComponent(String(id))}/import`, rest);
}

export interface InviteMobileAgentInput {
  requestId: string;
  name: string;
  email: string;
  phone: string;
}
export interface InviteMobileAgentOutput {
  message: string;
  repeated: boolean;
}
/** Invită un agent în agenție, cu verificările de pe site. Aceeași cheie trimisă de două ori nu trimite două invitații. */
export function inviteMobileAgent(input: InviteMobileAgentInput): Promise<InviteMobileAgentOutput> {
  return api.post<InviteMobileAgentOutput>(`/api/public/mobile/team`, input);
}

export interface ListMobileAcpInput {
  q?: string;
  offset?: number;
  propertyId?: string;
}
export interface ListMobileAcpOutput {
  analyses: {
    id: string;
    title: string;
    statusLabel: string;
    tone: string;
    line: string;
    value: string | null;
  }[];
  total: number;
  nextOffset: number | null;
}
/** Analizele comparative pe care le vede agentul, cele mai noi primele, cu căutare după titlu, câte 30. */
export function listMobileAcp(input: ListMobileAcpInput = {}): Promise<ListMobileAcpOutput> {
  return api.get<ListMobileAcpOutput>(`/api/public/mobile/acp` + "?input=" + encodeURIComponent(JSON.stringify(input)));
}

export interface ListMobileAcpReportsInput {
  id: string;
}
export interface ListMobileAcpReportsOutput {
  note: string;
  generateLabel: string;
  appendixLabel: string;
  empty: string;
  versions: {
    id: string;
    label: string;
    line: string;
  }[];
  reports: {
    id: string;
    analysisId: string;
    title: string;
    line: string;
    error: string | null;
    stateLabel: string;
    tone: string;
    hasFile: boolean;
  }[];
}
/** Rapoartele PDF ale analizei și versiunile pentru care se poate genera unul. */
export function listMobileAcpReports(input: ListMobileAcpReportsInput): Promise<ListMobileAcpReportsOutput> {
  const { id, ...rest } = input;
  return api.get<ListMobileAcpReportsOutput>(`/api/public/mobile/acp/${encodeURIComponent(String(id))}/reports` + "?input=" + encodeURIComponent(JSON.stringify(rest)));
}

export interface ListMobileAcpVersionsInput {
  id: string;
}
export interface ListMobileAcpVersionsOutput {
  currentId: string;
  latestId: string;
  note: string;
  historic: string | null;
  empty: string | null;
  newVersionLabel: string;
  versions: {
    id: string;
    title: string;
    current: boolean;
    badges: {
      label: string;
      tone: string;
    }[];
    line: string;
    rows: {
      label: string;
      value: string;
    }[];
  }[];
}
/** Versiunile unei analize, cu rândurile de pe site. */
export function listMobileAcpVersions(input: ListMobileAcpVersionsInput): Promise<ListMobileAcpVersionsOutput> {
  const { id, ...rest } = input;
  return api.get<ListMobileAcpVersionsOutput>(`/api/public/mobile/acp/${encodeURIComponent(String(id))}/versions` + "?input=" + encodeURIComponent(JSON.stringify(rest)));
}

export interface ListMobileActivitiesInput {
  from?: string;
  to?: string;
  status?: "planned" | "done" | "cancelled";
  kind?: "call" | "meeting" | "viewing" | "task" | "email" | "followup" | "note";
  mine?: boolean;
  newestFirst?: boolean;
  q?: string;
  offset?: number;
}
export interface ListMobileActivitiesOutput {
  activities: {
    id: string;
    kind: "call" | "meeting" | "viewing" | "task" | "email" | "followup" | "note" | "__unknown__";
    title: string;
    description: string;
    at: string;
    durationMinutes: number;
    status: "planned" | "done" | "cancelled" | "__unknown__";
    assignedTo: {
      id: string;
      name: string;
    } | null;
    property: {
      id: string;
      title: string;
    } | null;
    lead: {
      id: string;
      name: string;
      phone: string | null;
    } | null;
    contact: {
      id: string;
      name: string;
      phone: string | null;
    } | null;
    request: {
      id: string;
      title: string;
    } | null;
  }[];
  hasMore: boolean;
}
/** Activitățile pe care agentul le vede în CRM; cu `from` și `to` întoarce tot intervalul (calendar). */
export function listMobileActivities(input: ListMobileActivitiesInput = {}): Promise<ListMobileActivitiesOutput> {
  return api.get<ListMobileActivitiesOutput>(`/api/public/mobile/activities` + "?input=" + encodeURIComponent(JSON.stringify(input))).then((data) => _knownEnums(data, {"props":{"activities":{"items":{"props":{"kind":{"enum":["call","meeting","viewing","task","email","followup","note"]},"status":{"enum":["planned","done","cancelled"]}}}}}}) as ListMobileActivitiesOutput);
}

export interface ListMobileAgencyPortalsOutput {
  intro: string;
  portals: {
    id: string;
    name: string;
    logos: string[];
    stateLabel: string;
    stateTone: "good" | "waiting" | "bad" | "quiet" | "__unknown__";
    kind: "direct" | "confirmation" | "notice" | "site" | "__unknown__";
    hint: string | null;
  }[];
}
/** Lista din Setări → Portaluri pentru administratorul agenției: sigle, stare și cum se activează fiecare de pe telefon. */
export function listMobileAgencyPortals(): Promise<ListMobileAgencyPortalsOutput> {
  return api.get<ListMobileAgencyPortalsOutput>(`/api/public/mobile/portals`).then((data) => _knownEnums(data, {"props":{"portals":{"items":{"props":{"stateTone":{"enum":["good","waiting","bad","quiet"]},"kind":{"enum":["direct","confirmation","notice","site"]}}}}}}) as ListMobileAgencyPortalsOutput);
}

export interface ListMobileAgentsOutput {
  agents: {
    id: string;
    name: string;
  }[];
}
/** Colegii activi din agenție, pentru alegerea responsabilului unei activități. */
export function listMobileAgents(): Promise<ListMobileAgentsOutput> {
  return api.get<ListMobileAgentsOutput>(`/api/public/mobile/agents`);
}

export interface ListMobileArgusPlacesInput {
  kind: "counties" | "cities" | "areas";
  countyId?: number;
  cityId?: number;
  q?: string;
}
export interface ListMobileArgusPlacesOutput {
  places: {
    id: number;
    name: string;
  }[];
  truncated: boolean;
}
/** Județele, localitățile unui județ sau zonele unei localități din nomenclatorul Argus. */
export function listMobileArgusPlaces(input: ListMobileArgusPlacesInput): Promise<ListMobileArgusPlacesOutput> {
  return api.get<ListMobileArgusPlacesOutput>(`/api/public/mobile/argus/places` + "?input=" + encodeURIComponent(JSON.stringify(input)));
}

export interface ListMobileArgusPropertyTypesOutput {
  types: {
    id: number;
    label: string;
  }[];
}
/** Tipurile de proprietate Argus, pentru filtrul „Tip proprietate”. */
export function listMobileArgusPropertyTypes(): Promise<ListMobileArgusPropertyTypesOutput> {
  return api.get<ListMobileArgusPropertyTypesOutput>(`/api/public/mobile/argus/types`);
}

export interface ListMobileCallRequestsInput {
  kind: "contact" | "lead";
  id: string;
}
export interface ListMobileCallRequestsOutput {
  requests: {
    id: string;
    title: string;
  }[];
}
/** Cererile contactului sau ale lead-ului pe care agentul le poate completa dintr-o notiță de apel. */
export function listMobileCallRequests(input: ListMobileCallRequestsInput): Promise<ListMobileCallRequestsOutput> {
  return api.get<ListMobileCallRequestsOutput>(`/api/public/mobile/call-note/request` + "?input=" + encodeURIComponent(JSON.stringify(input)));
}

export interface ListMobileClipsInput {
  page?: number;
}
export interface ListMobileClipsOutput {
  clips: {
    id: string;
    title: string;
    fileName: string;
    line: string;
    propertyId: string | null;
    music: string;
    musicDetail: string | null;
    license: string | null;
  }[];
  total: number;
  totalLabel: string;
  nextPage: number | null;
  note: string;
  empty: string;
}
/** Clipurile mele: istoricul clipurilor generate de agent și muzica folosită, câte 24. */
export function listMobileClips(input: ListMobileClipsInput = {}): Promise<ListMobileClipsOutput> {
  return api.get<ListMobileClipsOutput>(`/api/public/mobile/clips` + "?input=" + encodeURIComponent(JSON.stringify(input)));
}

export interface ListMobileCollaborationClientsInput {
  q?: string;
}
export interface ListMobileCollaborationClientsOutput {
  clients: {
    kind: "contact" | "lead" | "__unknown__";
    id: string;
    label: string;
  }[];
}
/** Contactele și lead-urile deschise ale agentului, pentru alegerea clientului propus. */
export function listMobileCollaborationClients(input: ListMobileCollaborationClientsInput = {}): Promise<ListMobileCollaborationClientsOutput> {
  return api.get<ListMobileCollaborationClientsOutput>(`/api/public/mobile/collaboration/clients` + "?input=" + encodeURIComponent(JSON.stringify(input))).then((data) => _knownEnums(data, {"props":{"clients":{"items":{"props":{"kind":{"enum":["contact","lead"]}}}}}}) as ListMobileCollaborationClientsOutput);
}

export interface ListMobileCollaborationOffersInput {
  q?: string;
  /**
   * @maxItems 30
   */
  places?: string[];
  propertyType?: string;
  transaction?: "all" | "sale" | "rent";
  priceMin?: number | null;
  priceMax?: number | null;
  roomsMin?: number | null;
  surfaceMin?: number | null;
  agencyId?: string;
  sort?: "newest" | "price-asc" | "price-desc" | "commission-desc";
  offset?: number;
}
export interface ListMobileCollaborationOffersOutput {
  offers: {
    id: string;
    title: string;
    price: number | null;
    currency: string;
    typeLabel: string;
    transactionLabel: string | null;
    rooms: number | null;
    surface: number | null;
    place: string;
    commissionPercent: number | null;
    agencyName: string;
    agencyLogoUrl: string | null;
    photoUrl: string | null;
    imported: boolean;
    myProposals: number;
  }[];
  total: number;
  nextOffset: number | null;
}
/** Ofertele partenere, cu filtrele și sortarea de pe site, câte 24. */
export function listMobileCollaborationOffers(input: ListMobileCollaborationOffersInput = {}): Promise<ListMobileCollaborationOffersOutput> {
  return api.get<ListMobileCollaborationOffersOutput>(`/api/public/mobile/collaboration/offers` + "?input=" + encodeURIComponent(JSON.stringify(input)));
}

export interface ListMobileCollaborationProposalsOutput {
  outgoing: {
    id: string;
    propertyTitle: string;
    propertyCity: string | null;
    propertyPrice: number | null;
    propertyCurrency: string;
    commissionPercent: number | null;
    status: "pending" | "accepted" | "viewing" | "declined" | "closed" | "__unknown__";
    statusLabel: string;
    statusTone: "info" | "success" | "primary" | "danger" | "neutral" | "__unknown__";
    clientLabel: string;
    message: string | null;
    createdAt: string;
    updatedAt: string;
    ownerAgencyName: string;
    requesterAgencyName: string;
    requesterAgentName: string | null;
    direction: "outgoing" | "incoming" | "__unknown__";
    messageCount: number;
    photoUrl: string | null;
  }[];
  incoming: {
    id: string;
    propertyTitle: string;
    propertyCity: string | null;
    propertyPrice: number | null;
    propertyCurrency: string;
    commissionPercent: number | null;
    status: "pending" | "accepted" | "viewing" | "declined" | "closed" | "__unknown__";
    statusLabel: string;
    statusTone: "info" | "success" | "primary" | "danger" | "neutral" | "__unknown__";
    clientLabel: string;
    message: string | null;
    createdAt: string;
    updatedAt: string;
    ownerAgencyName: string;
    requesterAgencyName: string;
    requesterAgentName: string | null;
    direction: "outgoing" | "incoming" | "__unknown__";
    messageCount: number;
    photoUrl: string | null;
  }[];
  incomingPending: number;
}
/** Propunerile trimise și cererile primite ale agenției, cele mai recente întâi. */
export function listMobileCollaborationProposals(): Promise<ListMobileCollaborationProposalsOutput> {
  return api.get<ListMobileCollaborationProposalsOutput>(`/api/public/mobile/collaboration/proposals`).then((data) => _knownEnums(data, {"props":{"outgoing":{"items":{"props":{"status":{"enum":["pending","accepted","viewing","declined","closed"]},"statusTone":{"enum":["info","success","primary","danger","neutral"]},"direction":{"enum":["outgoing","incoming"]}}}},"incoming":{"items":{"props":{"status":{"enum":["pending","accepted","viewing","declined","closed"]},"statusTone":{"enum":["info","success","primary","danger","neutral"]},"direction":{"enum":["outgoing","incoming"]}}}}}}) as ListMobileCollaborationProposalsOutput);
}

export interface ListMobileCommissionsInput {
  from?: string | "";
  to?: string | "";
  agent?: string;
  kind?: string;
  ptype?: string;
  status?: string;
  currency?: "EUR" | "RON";
  offset?: number;
}
export interface ListMobileCommissionsOutput {
  isAdmin: boolean;
  description: string;
  currency: string;
  commissions: {
    id: string;
    title: string;
    line: string;
    agency: string;
    agent: string;
    statusLabel: string;
    tone: string;
    editable: boolean;
    lock: string | null;
  }[];
  total: number;
  nextOffset: number | null;
  totals: {
    count: string;
    currency: string;
    lines: {
      label: string;
      value: string;
    }[];
  };
  choices: {
    agents: {
      value: string;
      label: string;
    }[];
    kinds: {
      value: string;
      label: string;
    }[];
    types: {
      value: string;
      label: string;
    }[];
    payers: {
      value: string;
      label: string;
    }[];
    statuses: {
      value: string;
      label: string;
    }[];
    currencies: {
      value: string;
      label: string;
    }[];
  };
  webNote: string;
}
/** Comisioanele pe care le vede cel care cere (agentul pe ale lui, administratorul pe ale agenției), cu filtrele și totalurile site-ului, câte 30. */
export function listMobileCommissions(input: ListMobileCommissionsInput = {}): Promise<ListMobileCommissionsOutput> {
  return api.get<ListMobileCommissionsOutput>(`/api/public/mobile/commissions` + "?input=" + encodeURIComponent(JSON.stringify(input)));
}

export interface ListMobileContactsInput {
  q?: string;
  offset?: number;
}
export interface ListMobileContactsOutput {
  contacts: {
    id: string;
    name: string;
    type: "owner" | "buyer" | "tenant" | "investor" | "agent" | "partner" | "developer" | "company" | "__unknown__";
    phone: string | null;
    email: string | null;
    company: string | null;
    consent: boolean;
  }[];
  hasMore: boolean;
}
/** Contactele agenției, cele mai noi întâi, cu căutare după nume, telefon, email sau companie. */
export function listMobileContacts(input: ListMobileContactsInput = {}): Promise<ListMobileContactsOutput> {
  return api.get<ListMobileContactsOutput>(`/api/public/mobile/contacts` + "?input=" + encodeURIComponent(JSON.stringify(input))).then((data) => _knownEnums(data, {"props":{"contacts":{"items":{"props":{"type":{"enum":["owner","buyer","tenant","investor","agent","partner","developer","company"]}}}}}}) as ListMobileContactsOutput);
}

export interface ListMobileContractPropertiesInput {
  q?: string;
}
export interface ListMobileContractPropertiesOutput {
  properties: {
    id: string;
    label: string;
  }[];
}
/** Proprietățile din care se alege la un contract nou: cele mai noi 100 nearhivate pe care apelantul le vede, cu căutare după titlu sau referință. */
export function listMobileContractProperties(input: ListMobileContractPropertiesInput = {}): Promise<ListMobileContractPropertiesOutput> {
  return api.get<ListMobileContractPropertiesOutput>(`/api/public/mobile/contract-form/properties` + "?input=" + encodeURIComponent(JSON.stringify(input)));
}

export interface ListMobileContractsInput {
  q?: string;
  status?: string;
  kind?: string;
  /**
   * @maxItems 20
   */
  knows?: string[];
}
export interface ListMobileContractsOutput {
  contracts: {
    id: string;
    title: string;
    kind: string;
    kindLabel: string;
    status: string;
    statusLabel: string;
    statusTone: "neutral" | "success" | "warning" | "info" | "danger" | "__unknown__";
    number: string | null;
    clientName: string | null;
    propertyTitle: string | null;
    createdAt: string;
    signedAt: string | null;
    partiesTotal: number;
    partiesSigned: number;
  }[];
  kinds: {
    value: string;
    label: string;
  }[];
  statuses: {
    value: string;
    label: string;
  }[];
  truncated: boolean;
}
/** Contractele pe care apelantul le vede și pe site (agentul pe ale lui, administratorul pe ale agenției), cu căutare după titlu și filtre după tip și stare. */
export function listMobileContracts(input: ListMobileContractsInput = {}): Promise<ListMobileContractsOutput> {
  return api.get<ListMobileContractsOutput>(`/api/public/mobile/contracts` + "?input=" + encodeURIComponent(JSON.stringify(input))).then((data) => _knownEnums(data, {"props":{"contracts":{"items":{"props":{"statusTone":{"enum":["neutral","success","warning","info","danger"]}}}}}}) as ListMobileContractsOutput);
}

export interface ListMobileDevelopmentCandidatesInput {
  id: string;
  q?: string;
}
export interface ListMobileDevelopmentCandidatesOutput {
  candidates: {
    id: string;
    title: string;
    reference: string | null;
  }[];
  max: number;
}
/** Anunțurile agenției care se pot aloca în ansamblu, cu căutare. */
export function listMobileDevelopmentCandidates(input: ListMobileDevelopmentCandidatesInput): Promise<ListMobileDevelopmentCandidatesOutput> {
  const { id, ...rest } = input;
  return api.get<ListMobileDevelopmentCandidatesOutput>(`/api/public/mobile/developments/${encodeURIComponent(String(id))}/candidates` + "?input=" + encodeURIComponent(JSON.stringify(rest)));
}

export interface ListMobileDevelopmentsInput {
  q?: string;
  status?: string;
  offset?: number;
}
export interface ListMobileDevelopmentsOutput {
  developments: {
    id: string;
    name: string;
    developer: string | null;
    place: string | null;
    stage: string | null;
    delivery: string | null;
    activeUnits: number;
    totalUnits: number;
    price: string | null;
    agent: string | null;
    status: string;
    statusLabel: string;
    photoUrl: string | null;
  }[];
  total: number;
  nextOffset: number | null;
  statuses: {
    key: string;
    label: string;
  }[];
  canResync: boolean;
  webNote: string;
}
/** Ansamblurile pe care le vede agentul, cu căutare, status și numerele de pe site, câte 24. */
export function listMobileDevelopments(input: ListMobileDevelopmentsInput = {}): Promise<ListMobileDevelopmentsOutput> {
  return api.get<ListMobileDevelopmentsOutput>(`/api/public/mobile/developments` + "?input=" + encodeURIComponent(JSON.stringify(input)));
}

export interface ListMobileDevelopmentUnitsInput {
  id: string;
  offset?: number;
}
export interface ListMobileDevelopmentUnitsOutput {
  units: {
    id: string;
    title: string;
    reference: string | null;
    facts: string | null;
    price: string | null;
    statusLabel: string;
    publication: string;
    copy: boolean;
    photoUrl: string | null;
  }[];
  total: number;
  nextOffset: number | null;
}
/** Unitățile ansamblului, câte 24, în ordinea de pe site. */
export function listMobileDevelopmentUnits(input: ListMobileDevelopmentUnitsInput): Promise<ListMobileDevelopmentUnitsOutput> {
  const { id, ...rest } = input;
  return api.get<ListMobileDevelopmentUnitsOutput>(`/api/public/mobile/developments/${encodeURIComponent(String(id))}/units` + "?input=" + encodeURIComponent(JSON.stringify(rest)));
}

export interface ListMobileFloorPlansOutput {
  enabled: boolean;
  message: string | null;
  description: string;
  hint: string;
  cost: number;
  button: string;
  busy: boolean;
  runningNote: string;
  resultNote: string;
  deleteQuestion: {
    title: string;
    body: string;
    confirm: string;
  };
  webNote: string;
  credits: {
    used: number;
    limit: number;
    remaining: number;
    line: string;
  } | null;
  items: {
    id: string;
    running: boolean;
    done: boolean;
    statusLabel: string;
    tone: string;
    error: string | null;
    date: string;
    mine: boolean;
    canDelete: boolean;
    outputUrl: string | null;
    sourceUrl: string | null;
  }[];
}
/** Floor Planner: planurile 3D ale agenției, costul unei generări și creditele rămase. */
export function listMobileFloorPlans(): Promise<ListMobileFloorPlansOutput> {
  return api.get<ListMobileFloorPlansOutput>(`/api/public/mobile/floor-plans`);
}

export interface ListMobileLeadsInput {
  offset?: number;
  stage?: "new" | "contacted" | "qualified" | "viewing" | "offer" | "negotiation" | "transaction" | "won" | "lost";
  q?: string;
}
export interface ListMobileLeadsOutput {
  leads: {
    id: string;
    name: string;
    phone: string | null;
    wants: string;
    source: string;
    stage:
      | "new"
      | "contacted"
      | "qualified"
      | "viewing"
      | "offer"
      | "negotiation"
      | "transaction"
      | "won"
      | "lost"
      | "__unknown__";
    createdAt: string;
    propertyId: string | null;
    propertyTitle: string | null;
  }[];
  hasMore: boolean;
  stageCounts: {
    new?: number;
    contacted?: number;
    qualified?: number;
    viewing?: number;
    offer?: number;
    negotiation?: number;
    transaction?: number;
    won?: number;
    lost?: number;
  } | null;
}
/** Lead-urile agentului (asignate lui sau neasignate), cele mai noi întâi, opțional dintr-o singură etapă și cu căutare după nume, telefon sau ce caută; prima pagină aduce și numărătorile pe etape. */
export function listMobileLeads(input: ListMobileLeadsInput = {}): Promise<ListMobileLeadsOutput> {
  return api.get<ListMobileLeadsOutput>(`/api/public/mobile/leads` + "?input=" + encodeURIComponent(JSON.stringify(input))).then((data) => _knownEnums(data, {"props":{"leads":{"items":{"props":{"stage":{"enum":["new","contacted","qualified","viewing","offer","negotiation","transaction","won","lost"]}}}}}}) as ListMobileLeadsOutput);
}

export interface ListMobileMatchAlertsInput {
  status?: "new" | "sent" | "ignored";
  requestId?: string;
}
export interface ListMobileMatchAlertsOutput {
  alerts: {
    id: string;
    score: number;
    reasons: string[];
    misses: string[];
    priceDrop: boolean;
    status: "new" | "sent" | "ignored" | "__unknown__";
    createdAt: string;
    clientName: string;
    requestId: string;
    property: {
      id: string;
      title: string;
      city: string | null;
    };
  }[];
}
/** Potrivirile noi ale agentului (sau ale agenției, pentru administrator), cele mai recente întâi. */
export function listMobileMatchAlerts(input: ListMobileMatchAlertsInput = {}): Promise<ListMobileMatchAlertsOutput> {
  return api.get<ListMobileMatchAlertsOutput>(`/api/public/mobile/match-alerts` + "?input=" + encodeURIComponent(JSON.stringify(input))).then((data) => _knownEnums(data, {"props":{"alerts":{"items":{"props":{"status":{"enum":["new","sent","ignored"]}}}}}}) as ListMobileMatchAlertsOutput);
}

export interface ListMobileMatchesInput {
  minScore?: number;
  requestId?: string;
  propertyId?: string;
  mine?: boolean;
}
export interface ListMobileMatchesOutput {
  matches: {
    score: number;
    label: string;
    reasons: string[];
    misses: string[];
    saved: boolean;
    request: {
      id: string;
      title: string;
      kind: "buy" | "rent" | "invest" | "__unknown__";
      propertyType: string | null;
      budgetMin: number | null;
      budgetMax: number | null;
      currency: string;
      cities: string[];
      areas: string[];
      roomsMin: number | null;
      roomsMax: number | null;
      status: string;
      priority: string;
      contact: {
        id: string;
        name: string;
        phone: string | null;
      } | null;
      createdAt: string;
    };
    property: {
      id: string;
      title: string;
      zone: string;
      address: string;
      deal: "sale" | "rent" | "__unknown__";
      price: number | null;
      currency: string;
      pricePlusVat?: boolean;
      rooms: number | null;
      area: number | null;
      status:
        "draft" | "active" | "reserved" | "negotiation" | "sold" | "rented" | "expired" | "archived" | "__unknown__";
      photoUrl: string | null;
      hasDescription: boolean;
    };
  }[];
}
/** Perechile cerere–proprietate potrivite, cu același scor ca pe pagina Matching din CRM. */
export function listMobileMatches(input: ListMobileMatchesInput = {}): Promise<ListMobileMatchesOutput> {
  return api.get<ListMobileMatchesOutput>(`/api/public/mobile/matches` + "?input=" + encodeURIComponent(JSON.stringify(input))).then((data) => _knownEnums(data, {"props":{"matches":{"items":{"props":{"request":{"props":{"kind":{"enum":["buy","rent","invest"]}}},"property":{"props":{"deal":{"enum":["sale","rent"]},"status":{"enum":["draft","active","reserved","negotiation","sold","rented","expired","archived"]}}}}}}}}) as ListMobileMatchesOutput);
}

export interface ListMobileNotificationsInput {
  offset?: number;
  filter?: "main" | "unread" | "portal";
}
export interface ListMobileNotificationsOutput {
  notifications: {
    id: string;
    kind: "lead" | "match" | "activity" | "portal" | "other" | "__unknown__";
    title: string;
    body: string | null;
    createdAt: string;
    read: boolean;
    opens: {
      screen: "property" | "portals" | "request" | "contact" | "lead" | "leads" | "matches" | "__unknown__";
      id: string | null;
    } | null;
    webUrl: string | null;
    collaboration?: {
      proposalId: string | null;
    } | null;
    display?: {
      title: string;
      detail: string | null;
      tone: "success" | "error" | "info" | "neutral" | "__unknown__";
    };
    ticket?: {
      id: string | null;
    } | null;
    platform?: {
      kind: "registration" | "subscription" | "__unknown__";
      id: string | null;
    } | null;
  }[];
  hasMore: boolean;
  unread: number;
  portal: {
    total: number;
    unread: number;
  } | null;
  portalDays:
    | {
        day: string;
        kind: "failed" | "republished" | "published" | "__unknown__";
        listings: number;
        portals: number | null;
        errors: number;
        at: string;
        unread: boolean;
      }[]
    | null;
}
/** Notificările agentului, aceleași ca pe site, cele mai noi întâi. */
export function listMobileNotifications(input: ListMobileNotificationsInput = {}): Promise<ListMobileNotificationsOutput> {
  return api.get<ListMobileNotificationsOutput>(`/api/public/mobile/notifications` + "?input=" + encodeURIComponent(JSON.stringify(input))).then((data) => _knownEnums(data, {"props":{"notifications":{"items":{"props":{"kind":{"enum":["lead","match","activity","portal","other"]},"opens":{"anyOf":{"object":{"props":{"screen":{"enum":["property","portals","request","contact","lead","leads","matches"]}}}}},"display":{"props":{"tone":{"enum":["success","error","info","neutral"]}}},"platform":{"anyOf":{"object":{"props":{"kind":{"enum":["registration","subscription"]}}}}}}}},"portalDays":{"anyOf":{"array":{"items":{"props":{"kind":{"enum":["failed","republished","published"]}}}}}}}}) as ListMobileNotificationsOutput);
}

export interface ListMobileOwnerListingCommentsInput {
  id: string;
}
export interface ListMobileOwnerListingCommentsOutput {
  comments: {
    id: string;
    authorName: string;
    agencyName: string | null;
    body: string;
    createdAt: string;
  }[];
}
/** Comentariile unui anunț de la particulari, vizibile agenților din orice agenție, de la cel mai vechi. */
export function listMobileOwnerListingComments(input: ListMobileOwnerListingCommentsInput): Promise<ListMobileOwnerListingCommentsOutput> {
  const { id, ...rest } = input;
  return api.get<ListMobileOwnerListingCommentsOutput>(`/api/public/mobile/owner-listings/${encodeURIComponent(String(id))}/comments` + "?input=" + encodeURIComponent(JSON.stringify(rest)));
}

export interface ListMobileOwnerListingsInput {
  q?: string;
  transaction?: "sale" | "rent" | "rent_day";
  category?: "apartamente" | "case" | "comerciale" | "terenuri";
  /**
   * @maxItems 50
   */
  places?: string[];
  /**
   * @maxItems 5
   */
  rooms?: number[];
  priceMin?: number;
  priceMax?: number;
  surfaceMin?: number;
  surfaceMax?: number;
  floorMin?: number;
  floorMax?: number;
  yearMin?: number;
  yearMax?: number;
  yearUnknown?: boolean;
  source?: string;
  days?: number;
  sort?: "newest" | "price_asc" | "price_desc" | "surface_desc";
  page?: number;
  externalId?: string;
}
export interface ListMobileOwnerListingsOutput {
  listings: {
    id: string;
    title: string;
    price: number | null;
    currency: string;
    priceSuffix: string;
    transactionLabel: string | null;
    propertyType: string | null;
    rooms: number | null;
    surface: number | null;
    floor: string | null;
    place: string;
    source: string;
    sourceLabel: string;
    firstSeenAt: string | null;
    isNewToday: boolean;
    photoUrl: string | null;
    photoCount: number;
    hasPhone: boolean;
  }[];
  total: number;
  newToday: number;
  hasMore: boolean;
  sources: {
    value: string;
    label: string;
  }[];
}
/** Anunțuri particulari (MAP Habitoo): o pagină filtrată și sortată ca pe site, cu totalul și anunțurile noi de azi. */
export function listMobileOwnerListings(input: ListMobileOwnerListingsInput = {}): Promise<ListMobileOwnerListingsOutput> {
  return api.get<ListMobileOwnerListingsOutput>(`/api/public/mobile/owner-listings` + "?input=" + encodeURIComponent(JSON.stringify(input)));
}

export interface ListMobileOwnerPlacesInput {
  q?: string;
  parent?: string;
}
export interface ListMobileOwnerPlacesOutput {
  places: {
    token: string;
    label: string;
    path: string;
    count: number;
    level: number;
    hasChildren: boolean;
  }[];
}
/** Un nivel din „Localități și zone” pentru Anunțuri particulari: județele, ce e sub un loc ales sau rezultatele unei căutări, cu numărul de anunțuri. */
export function listMobileOwnerPlaces(input: ListMobileOwnerPlacesInput = {}): Promise<ListMobileOwnerPlacesOutput> {
  return api.get<ListMobileOwnerPlacesOutput>(`/api/public/mobile/owner-places` + "?input=" + encodeURIComponent(JSON.stringify(input)));
}

export interface ListMobilePlatformAgenciesInput {
  search?: string;
  filter?: "all" | "active" | "trial" | "expired" | "blocked";
  offset?: number;
}
export interface ListMobilePlatformAgenciesOutput {
  agencies: {
    id: string;
    name: string;
    place: string | null;
    state: {
      label: string;
      tone: string;
    };
    plan: string;
    validity: string;
  }[];
  next: number | null;
  filters: {
    value: string;
    label: string;
  }[];
  empty: {
    title: string;
    description: string;
  };
}
/** Agențiile platformei, pe pagini, cu căutare și filtru (active, în probă, expirate, blocate). Doar superadmin. */
export function listMobilePlatformAgencies(input: ListMobilePlatformAgenciesInput = {}): Promise<ListMobilePlatformAgenciesOutput> {
  return api.get<ListMobilePlatformAgenciesOutput>(`/api/public/mobile/platform/agencies` + "?input=" + encodeURIComponent(JSON.stringify(input)));
}

export interface ListMobilePlatformAgencyStatesInput {
  search?: string;
  offset?: number;
}
export interface ListMobilePlatformAgencyStatesOutput {
  totals: {
    label: string;
    value: string;
  }[];
  rows: {
    id: string;
    name: string;
    state: {
      label: string;
      tone: string;
    };
    place: string;
    plan: string;
    seats: string;
    subscription: string;
    trial: string | null;
    changes: string;
    history: {
      id: string;
      when: string;
      label: string;
      detail: string | null;
      by: string;
    }[];
  }[];
  next: number | null;
  empty: {
    title: string;
    description: string;
  };
  historyEmpty: string;
}
/** Pagina „Stare agenții”: planul, locurile ocupate, abonamentul și istoricul schimbărilor fiecărei agenții, cu căutare după nume sau oraș, pe pagini. Doar superadmin. */
export function listMobilePlatformAgencyStates(input: ListMobilePlatformAgencyStatesInput = {}): Promise<ListMobilePlatformAgencyStatesOutput> {
  return api.get<ListMobilePlatformAgencyStatesOutput>(`/api/public/mobile/platform/agency-states` + "?input=" + encodeURIComponent(JSON.stringify(input)));
}

export interface ListMobilePlatformAuditInput {
  search?: string;
  period?: "all" | "today" | "week" | "month";
  agencyId?: string;
  offset?: number;
}
export interface ListMobilePlatformAuditOutput {
  rows: {
    id: string;
    action: string;
    entity: string;
    actor: string;
    agency: string;
    when: string;
  }[];
  next: number | null;
  filters: {
    value: string;
    label: string;
  }[];
  empty: {
    title: string;
    description: string;
  };
  agency: string | null;
}
/** Jurnalul de audit al platformei: cine a făcut ce și când, cu căutare după acțiune sau entitate, perioadă și agenție, pe pagini. Doar superadmin. */
export function listMobilePlatformAudit(input: ListMobilePlatformAuditInput = {}): Promise<ListMobilePlatformAuditOutput> {
  return api.get<ListMobilePlatformAuditOutput>(`/api/public/mobile/platform/audit` + "?input=" + encodeURIComponent(JSON.stringify(input)));
}

export interface ListMobilePlatformDeletedInput {
  kind?: "properties" | "leads";
  search?: string;
  offset?: number;
}
export interface ListMobilePlatformDeletedOutput {
  rows: {
    id: string;
    title: string;
    lines: {
      label: string;
      value: string;
    }[];
    when: string;
    restore: {
      question: string;
      warning: string | null;
      confirm: string;
      busy: string;
    };
  }[];
  next: number | null;
  kinds: {
    value: string;
    label: string;
  }[];
  searchLabel: string;
  empty: {
    title: string;
    description: string;
  };
  note: string;
}
/** Anunțurile sau lead-urile șterse din toate agențiile, cu căutare, pe pagini, fiecare cu întrebarea restabilirii. Doar superadmin. */
export function listMobilePlatformDeleted(input: ListMobilePlatformDeletedInput = {}): Promise<ListMobilePlatformDeletedOutput> {
  return api.get<ListMobilePlatformDeletedOutput>(`/api/public/mobile/platform/deleted` + "?input=" + encodeURIComponent(JSON.stringify(input)));
}

export interface ListMobilePlatformPortalRequestsInput {
  filter?: "pending" | "all";
  offset?: number;
}
export interface ListMobilePlatformPortalRequestsOutput {
  requests: {
    id: string;
    agencyName: string;
    portalName: string;
    requested: string;
    note: string | null;
    pending: boolean;
    state: {
      label: string;
      tone: string;
    };
    resolved: string | null;
    approve: {
      question: string;
      warning: string | null;
      confirm: string;
      busy: string;
    } | null;
    reject: {
      question: string;
      warning: string | null;
      confirm: string;
      busy: string;
      reasonLabel: string;
      reasonRequired: boolean;
      reasonMax: number;
    } | null;
    site: {
      label: string;
      note: string;
      url: string;
    } | null;
  }[];
  next: number | null;
  filters: {
    value: string;
    label: string;
  }[];
  empty: {
    title: string;
    description: string;
  };
}
/** Cererile de activare a portalurilor, cu agenția și portalul, pe pagini. Fără date de conectare. Doar superadmin. */
export function listMobilePlatformPortalRequests(input: ListMobilePlatformPortalRequestsInput = {}): Promise<ListMobilePlatformPortalRequestsOutput> {
  return api.get<ListMobilePlatformPortalRequestsOutput>(`/api/public/mobile/platform/portals` + "?input=" + encodeURIComponent(JSON.stringify(input)));
}

export interface ListMobilePlatformRegistrationsOutput {
  requests: {
    id: string;
    agencyName: string;
    company: string;
    contact: string;
    requested: string;
    anaf: string | null;
    anafWarning: boolean;
  }[];
  empty: {
    title: string;
    description: string;
  };
}
/** Cererile de înscriere în așteptare, cele mai noi întâi, cu starea firmei la ANAF. Doar superadmin. */
export function listMobilePlatformRegistrations(): Promise<ListMobilePlatformRegistrationsOutput> {
  return api.get<ListMobilePlatformRegistrationsOutput>(`/api/public/mobile/platform/registrations`);
}

export interface ListMobilePlatformSubscriptionsOutput {
  requests: {
    id: string;
    agencyName: string;
    requestedPlan: string;
    price: string;
    currentPlan: string;
    requester: string;
    note: string | null;
    pending: boolean;
    statusLabel: string;
    statusTone: "waiting" | "good" | "bad" | "quiet" | "__unknown__";
    resolved: string | null;
    approve: {
      question: string;
      warning: string | null;
      confirm: string;
      busy: string;
    } | null;
    reject: {
      question: string;
      warning: string | null;
      confirm: string;
      busy: string;
      reasonLabel: string;
      reasonRequired: boolean;
      reasonMax: number;
    } | null;
  }[];
  pending: number;
  empty: {
    title: string;
    description: string;
  };
  emptyAll: {
    title: string;
    description: string;
  };
}
/** Cererile de abonament: toate cele în așteptare și cele mai noi rezolvate, cu planul cerut și cel actual. Doar superadmin. */
export function listMobilePlatformSubscriptions(): Promise<ListMobilePlatformSubscriptionsOutput> {
  return api.get<ListMobilePlatformSubscriptionsOutput>(`/api/public/mobile/platform/subscriptions`).then((data) => _knownEnums(data, {"props":{"requests":{"items":{"props":{"statusTone":{"enum":["waiting","good","bad","quiet"]}}}}}}) as ListMobilePlatformSubscriptionsOutput);
}

export interface ListMobilePlatformTicketsInput {
  filter?: "open" | "resolved";
  offset?: number;
}
export interface ListMobilePlatformTicketsOutput {
  tickets: {
    id: string;
    subject: string;
    category: string;
    status: {
      label: string;
      tone: string;
    };
    lastMessageAt: string;
    staffReplied: boolean;
    openedBy: string;
    agency: string;
    waiting: boolean;
  }[];
  next: number | null;
  filters: {
    value: string;
    label: string;
  }[];
  empty: {
    title: string;
    description: string;
  };
}
/** Tichetele de suport ale tuturor agențiilor, deschise sau rezolvate, pe pagini. Doar superadmin. */
export function listMobilePlatformTickets(input: ListMobilePlatformTicketsInput = {}): Promise<ListMobilePlatformTicketsOutput> {
  return api.get<ListMobilePlatformTicketsOutput>(`/api/public/mobile/platform/tickets` + "?input=" + encodeURIComponent(JSON.stringify(input)));
}

export interface ListMobilePlatformUsersInput {
  search?: string;
  offset?: number;
}
export interface ListMobilePlatformUsersOutput {
  users: {
    id: string;
    name: string;
    email: string | null;
    role: string;
    agency: string;
    lastSignIn: string;
    state: {
      label: string;
      tone: string;
    };
    toggle: {
      active: boolean;
      label: string;
      ask: {
        question: string;
        warning: string | null;
        confirm: string;
        busy: string;
      };
    } | null;
  }[];
  next: number | null;
  empty: {
    title: string;
    description: string;
  };
}
/** Utilizatorii platformei, pe pagini, cu căutare: rol, agenție și ultima intrare. Fără parole. Doar superadmin. */
export function listMobilePlatformUsers(input: ListMobilePlatformUsersInput = {}): Promise<ListMobilePlatformUsersOutput> {
  return api.get<ListMobilePlatformUsersOutput>(`/api/public/mobile/platform/users` + "?input=" + encodeURIComponent(JSON.stringify(input)));
}

export interface ListMobilePropertiesInput {
  q?: string;
  deal?: "sale" | "rent";
  offset?: number;
}
export interface ListMobilePropertiesOutput {
  properties: {
    id: string;
    title: string;
    zone: string;
    address: string;
    deal: "sale" | "rent" | "__unknown__";
    price: number | null;
    currency: string;
    pricePlusVat?: boolean;
    rooms: number | null;
    area: number | null;
    status:
      "draft" | "active" | "reserved" | "negotiation" | "sold" | "rented" | "expired" | "archived" | "__unknown__";
    photoUrl: string | null;
    hasDescription: boolean;
    reference: string | null;
    floor: string | null;
    portalCount: number;
    newLeads: number;
  }[];
  hasMore: boolean;
}
/** Proprietățile pe care agentul le vede în CRM, cele mai recent modificate întâi. */
export function listMobileProperties(input: ListMobilePropertiesInput = {}): Promise<ListMobilePropertiesOutput> {
  return api.get<ListMobilePropertiesOutput>(`/api/public/mobile/properties` + "?input=" + encodeURIComponent(JSON.stringify(input))).then((data) => _knownEnums(data, {"props":{"properties":{"items":{"props":{"deal":{"enum":["sale","rent"]},"status":{"enum":["draft","active","reserved","negotiation","sold","rented","expired","archived"]}}}}}}) as ListMobilePropertiesOutput);
}

export interface ListMobilePropertyDocumentsInput {
  id: string;
}
export interface ListMobilePropertyDocumentsOutput {
  documents: {
    id: string;
    name: string;
    detail: string;
  }[];
  emptyTitle: string;
  emptyNote: string;
}
/** Documentele proprietății, cele mai noi primele. */
export function listMobilePropertyDocuments(input: ListMobilePropertyDocumentsInput): Promise<ListMobilePropertyDocumentsOutput> {
  const { id, ...rest } = input;
  return api.get<ListMobilePropertyDocumentsOutput>(`/api/public/mobile/properties/${encodeURIComponent(String(id))}/documents` + "?input=" + encodeURIComponent(JSON.stringify(rest)));
}

export interface ListMobilePropertyPhotosInput {
  id: string;
}
export interface ListMobilePropertyPhotosOutput {
  photos: {
    id: string;
    url: string | null;
    cover: boolean;
  }[];
}
/** Galeria unei proprietăți, în ordinea de pe site, cu coperta prima. */
export function listMobilePropertyPhotos(input: ListMobilePropertyPhotosInput): Promise<ListMobilePropertyPhotosOutput> {
  const { id, ...rest } = input;
  return api.get<ListMobilePropertyPhotosOutput>(`/api/public/mobile/properties/${encodeURIComponent(String(id))}/photos` + "?input=" + encodeURIComponent(JSON.stringify(rest)));
}

export interface ListMobileRequestsInput {
  q?: string;
  offset?: number;
}
export interface ListMobileRequestsOutput {
  requests: {
    id: string;
    title: string;
    kind: "buy" | "rent" | "invest" | "__unknown__";
    propertyType: string | null;
    budgetMin: number | null;
    budgetMax: number | null;
    currency: string;
    cities: string[];
    areas: string[];
    roomsMin: number | null;
    roomsMax: number | null;
    status: string;
    priority: string;
    contact: {
      id: string;
      name: string;
      phone: string | null;
    } | null;
    createdAt: string;
  }[];
  hasMore: boolean;
}
/** Cererile pe care agentul le vede în CRM, cele mai noi întâi. */
export function listMobileRequests(input: ListMobileRequestsInput = {}): Promise<ListMobileRequestsOutput> {
  return api.get<ListMobileRequestsOutput>(`/api/public/mobile/requests` + "?input=" + encodeURIComponent(JSON.stringify(input))).then((data) => _knownEnums(data, {"props":{"requests":{"items":{"props":{"kind":{"enum":["buy","rent","invest"]}}}}}}) as ListMobileRequestsOutput);
}

export interface ListMobileViewingsInput {
  from: string;
}
export interface ListMobileViewingsOutput {
  viewings: {
    id: string;
    at: string;
    title: string;
    done: boolean;
    property: {
      id: string;
      title: string;
      zone: string;
      address: string;
      deal: "sale" | "rent" | "__unknown__";
      price: number | null;
      currency: string;
      pricePlusVat?: boolean;
      rooms: number | null;
      area: number | null;
      status:
        "draft" | "active" | "reserved" | "negotiation" | "sold" | "rented" | "expired" | "archived" | "__unknown__";
      photoUrl: string | null;
      hasDescription: boolean;
    } | null;
    person: {
      name: string;
      phone: string | null;
      leadId: string | null;
    } | null;
  }[];
}
/** Vizionările agentului din ziua cerută și din următoarele 7 zile. */
export function listMobileViewings(input: ListMobileViewingsInput): Promise<ListMobileViewingsOutput> {
  return api.get<ListMobileViewingsOutput>(`/api/public/mobile/viewings` + "?input=" + encodeURIComponent(JSON.stringify(input))).then((data) => _knownEnums(data, {"props":{"viewings":{"items":{"props":{"property":{"anyOf":{"object":{"props":{"deal":{"enum":["sale","rent"]},"status":{"enum":["draft","active","reserved","negotiation","sold","rented","expired","archived"]}}}}}}}}}}) as ListMobileViewingsOutput);
}

export interface LogMobilePromotionShareInput {
  id: string;
  what: "phone" | "poster" | "poster_shared";
}
export interface LogMobilePromotionShareOutput {
  done: boolean;
}
/** Notează în jurnalul proprietății o distribuire făcută din telefon. */
export function logMobilePromotionShare(input: LogMobilePromotionShareInput): Promise<LogMobilePromotionShareOutput> {
  const { id, ...rest } = input;
  return api.put<LogMobilePromotionShareOutput>(`/api/public/mobile/properties/${encodeURIComponent(String(id))}/promotion`, rest);
}

export interface MarkMobileHabiTourInput {
  mark: "started" | "later" | "part";
  part?: "pornire" | "proprietati" | "organizare" | "piata" | "cont";
}
export interface MarkMobileHabiTourOutput {
  offer: boolean;
  done: string[];
}
/** Ține minte că turul de pe telefon a pornit, a fost amânat sau că o parte a fost văzută până la capăt. */
export function markMobileHabiTour(input: MarkMobileHabiTourInput): Promise<MarkMobileHabiTourOutput> {
  return api.post<MarkMobileHabiTourOutput>(`/api/public/mobile/habi-tour`, input);
}

export interface MarkMobileNotificationsReadInput {
  /**
   * @minItems 1
   * @maxItems 200
   */
  ids?: string[];
}
export interface MarkMobileNotificationsReadOutput {
  unread: number;
}
/** Marchează citite notificările date sau, fără listă, toate notificările necitite ale agentului. */
export function markMobileNotificationsRead(input: MarkMobileNotificationsReadInput = {}): Promise<MarkMobileNotificationsReadOutput> {
  return api.post<MarkMobileNotificationsReadOutput>(`/api/public/mobile/notifications`, input);
}

export interface MarkMobileWhatsappReadInput {
  contactId?: string;
  leadId?: string;
  phone?: string;
}
export interface MarkMobileWhatsappReadOutput {
  ok: boolean;
}
/** Marchează citite mesajele primite din conversația deschisă. */
export function markMobileWhatsappRead(input: MarkMobileWhatsappReadInput = {}): Promise<MarkMobileWhatsappReadOutput> {
  return api.put<MarkMobileWhatsappReadOutput>(`/api/public/mobile/whatsapp/thread`, input);
}

export interface OpenMobileContractDocumentInput {
  id: string;
}
export interface OpenMobileContractDocumentOutput {
  url: string;
  signed: boolean;
  validMinutes: number;
}
/** Adresa temporară (10 minute) a PDF-ului: documentul semnat, altfel PDF-ul curent generat ca pe site. */
export function openMobileContractDocument(input: OpenMobileContractDocumentInput): Promise<OpenMobileContractDocumentOutput> {
  const { id, ...rest } = input;
  return api.post<OpenMobileContractDocumentOutput>(`/api/public/mobile/contracts/${encodeURIComponent(String(id))}/document`, rest);
}

export interface OpenMobilePropertyDocumentInput {
  id: string;
  docId: string;
}
export interface OpenMobilePropertyDocumentOutput {
  url: string;
  name: string;
}
/** Adresa temporară a unui document, pentru deschidere. */
export function openMobilePropertyDocument(input: OpenMobilePropertyDocumentInput): Promise<OpenMobilePropertyDocumentOutput> {
  const { id, docId, ...rest } = input;
  return api.get<OpenMobilePropertyDocumentOutput>(`/api/public/mobile/properties/${encodeURIComponent(String(id))}/documents/${encodeURIComponent(String(docId))}` + "?input=" + encodeURIComponent(JSON.stringify(rest)));
}

export interface PostMobileCollaborationMessageInput {
  id: string;
  body: string;
}
export interface PostMobileCollaborationMessageOutput {
  id: string;
  propertyTitle: string;
  propertyCity: string | null;
  propertyPrice: number | null;
  propertyCurrency: string;
  commissionPercent: number | null;
  status: "pending" | "accepted" | "viewing" | "declined" | "closed" | "__unknown__";
  statusLabel: string;
  statusTone: "info" | "success" | "primary" | "danger" | "neutral" | "__unknown__";
  clientLabel: string;
  message: string | null;
  createdAt: string;
  updatedAt: string;
  ownerAgencyName: string;
  requesterAgencyName: string;
  requesterAgentName: string | null;
  direction: "outgoing" | "incoming" | "__unknown__";
  messageCount: number;
  photoUrl: string | null;
  messages: {
    id: string;
    body: string;
    createdAt: string;
    senderName: string | null;
    agencyName: string;
    mine: boolean;
  }[];
  canChangeStatus: boolean;
  statuses: {
    value: "pending" | "accepted" | "viewing" | "declined" | "closed" | "__unknown__";
    label: string;
  }[];
  moderation?: {
    blocked: boolean;
    blockedByMyAgency: boolean;
    canBlock: boolean;
    canUnblock: boolean;
    agencyName: string;
    notice: string | null;
    blockNote?: string | null;
    reasons: {
      value: string;
      label: string;
    }[];
    detailsMax: number;
  };
}
/** Scrie un mesaj în discuția propunerii; întoarce discuția la zi. */
export function postMobileCollaborationMessage(input: PostMobileCollaborationMessageInput): Promise<PostMobileCollaborationMessageOutput> {
  const { id, ...rest } = input;
  return api.post<PostMobileCollaborationMessageOutput>(`/api/public/mobile/collaboration/proposals/${encodeURIComponent(String(id))}/messages`, rest).then((data) => _knownEnums(data, {"props":{"status":{"enum":["pending","accepted","viewing","declined","closed"]},"statusTone":{"enum":["info","success","primary","danger","neutral"]},"direction":{"enum":["outgoing","incoming"]},"statuses":{"items":{"props":{"value":{"enum":["pending","accepted","viewing","declined","closed"]}}}}}}) as PostMobileCollaborationMessageOutput);
}

export interface PostMobilePropertyToFacebookInput {
  id: string;
  pageId: string;
  kind: "photos" | "poster" | "link";
  message: string;
  /**
   * @maxItems 10
   */
  photoIds: string[];
  file?: string;
  confirmed: boolean;
}
export interface PostMobilePropertyToFacebookOutput {
  message: string;
  url: string | null;
}
/** Postează pe pagina de Facebook a agenției, numai cu confirmarea agentului (`confirmed`). */
export function postMobilePropertyToFacebook(input: PostMobilePropertyToFacebookInput): Promise<PostMobilePropertyToFacebookOutput> {
  const { id, ...rest } = input;
  return api.post<PostMobilePropertyToFacebookOutput>(`/api/public/mobile/properties/${encodeURIComponent(String(id))}/promotion/facebook`, rest);
}

export interface PostMobilePropertyToGoogleInput {
  id: string;
  text: string;
  cta: "learn_more" | "call";
  imageId: string;
  edit: boolean;
  confirmed: boolean;
}
export interface PostMobilePropertyToGoogleOutput {
  google: {
    title: string;
    text: string;
    profile: string | null;
    reason: string | null;
    state: string;
    stateNote: string | null;
    postedLine: string | null;
    url: string | null;
    posted: boolean;
    draft: {
      text: string;
      cta: string;
      imageId: string | null;
    };
    max: number;
    ctas: {
      id: string;
      label: string;
      hint: string;
    }[];
    actions: {
      publish: string;
      confirm: string;
      warning: string;
      remove: string | null;
      removeQuestion: string;
    };
  } | null;
  gone: boolean;
}
/** Publică sau modifică postarea de pe profilul Google al agenției, numai cu confirmarea agentului (`confirmed`). */
export function postMobilePropertyToGoogle(input: PostMobilePropertyToGoogleInput): Promise<PostMobilePropertyToGoogleOutput> {
  const { id, ...rest } = input;
  return api.post<PostMobilePropertyToGoogleOutput>(`/api/public/mobile/properties/${encodeURIComponent(String(id))}/promotion/google`, rest);
}

export interface PostMobilePropertyToInstagramInput {
  id: string;
  accountId: string;
  kind: "ig_poster" | "ig_album" | "ig_photo" | "ig_story";
  text: string;
  /**
   * @minItems 1
   * @maxItems 10
   */
  files: string[];
  confirmed: boolean;
}
export interface PostMobilePropertyToInstagramOutput {
  message: string;
  url: string | null;
}
/** Postează pe contul de Instagram al agenției, numai cu confirmarea agentului (`confirmed`). */
export function postMobilePropertyToInstagram(input: PostMobilePropertyToInstagramInput): Promise<PostMobilePropertyToInstagramOutput> {
  const { id, ...rest } = input;
  return api.post<PostMobilePropertyToInstagramOutput>(`/api/public/mobile/properties/${encodeURIComponent(String(id))}/promotion/instagram`, rest);
}

export interface PrepareMobileMatchAlertDraftInput {
  id: string;
  regenerate?: boolean;
}
export interface PrepareMobileMatchAlertDraftOutput {
  text: string;
  isAi: boolean;
  notice: string | null;
  phone: string | null;
  email: string | null;
  subject: string;
}
/** Mesajul pregătit pentru client la o potrivire (ciornă AI sau mesaj simplu). Nu trimite nimic. */
export function prepareMobileMatchAlertDraft(input: PrepareMobileMatchAlertDraftInput): Promise<PrepareMobileMatchAlertDraftOutput> {
  const { id, ...rest } = input;
  return api.post<PrepareMobileMatchAlertDraftOutput>(`/api/public/mobile/match-alerts/${encodeURIComponent(String(id))}/draft`, rest);
}

export interface PrepareMobilePropertyOfferInput {
  id: string;
  kind: "client" | "collaborator";
  channel: "whatsapp" | "email" | "sms" | "copy";
  recipient: string;
  message: string;
  sendKey: string;
  contactId?: string | null;
  leadId?: string | null;
  code?: string;
  agentId?: string | null;
  recipientName?: string;
}
export interface PrepareMobilePropertyOfferOutput {
  message: string;
  link: string;
  phone: string | null;
  url: string | null;
}
/** Verifică trimiterea înainte ca telefonul să deschidă WhatsApp, SMS sau meniul de distribuire. */
export function prepareMobilePropertyOffer(input: PrepareMobilePropertyOfferInput): Promise<PrepareMobilePropertyOfferOutput> {
  const { id, ...rest } = input;
  return api.put<PrepareMobilePropertyOfferOutput>(`/api/public/mobile/properties/${encodeURIComponent(String(id))}/offer`, rest);
}

export interface PreviewMobileContactDeletionInput {
  /**
   * @minItems 1
   * @maxItems 500
   */
  ids: string[];
}
export interface PreviewMobileContactDeletionOutput {
  contacts: number;
  deletable: number;
  links: {
    label: string;
    count: number;
  }[];
  blocked: {
    contactId: string;
    contractId: string;
    reason: string;
  }[];
  confirmCount: number | null;
  confirmPrompt: string | null;
}
/** Ce este legat de contactele alese și care nu se pot șterge, înainte de ștergere; numai administratorul agenției. */
export function previewMobileContactDeletion(input: PreviewMobileContactDeletionInput): Promise<PreviewMobileContactDeletionOutput> {
  return api.post<PreviewMobileContactDeletionOutput>(`/api/public/mobile/contacts/deletion/preview`, input);
}

export interface ProposeMobileAutofillInput {
  id: string;
  text: string;
  withPhotos: boolean;
}
export interface ProposeMobileAutofillOutput {
  fields: {
    key: string;
    label: string;
    value: string | number | boolean | string[];
    valueText: string;
    source: string;
    review: boolean;
    formOnly: boolean;
  }[];
  corrections: {
    key: string;
    label: string;
    currentText: string;
    value: string | number | boolean | string[];
    valueText: string;
    reason: string;
    formOnly: boolean;
  }[];
  description: string | null;
  photosUsed: number;
}
/** „Anunț din poze și voce”: propune valori pentru câmpurile anunțului din pozele salvate și din ce a spus sau scris agentul, cu regulile de pe site. Nu salvează nimic. */
export function proposeMobileAutofill(input: ProposeMobileAutofillInput): Promise<ProposeMobileAutofillOutput> {
  const { id, ...rest } = input;
  return api.post<ProposeMobileAutofillOutput>(`/api/public/mobile/properties/${encodeURIComponent(String(id))}/autofill`, rest);
}

export interface ProposeMobilePropertyDescriptionInput {
  id: string;
  tone: "professional" | "warm" | "premium";
  length: "short" | "medium" | "long";
  withPrice: boolean;
  withAddress: boolean;
  withPhotos: boolean;
}
export interface ProposeMobilePropertyDescriptionOutput {
  title: string;
  description: string;
  valid: boolean;
  warnings: string[];
  photosUsed: number;
}
/** Propune un titlu și o descriere din datele salvate ale anunțului, cu aceleași verificări ca pe site; nu salvează nimic. */
export function proposeMobilePropertyDescription(input: ProposeMobilePropertyDescriptionInput): Promise<ProposeMobilePropertyDescriptionOutput> {
  const { id, ...rest } = input;
  return api.post<ProposeMobilePropertyDescriptionOutput>(`/api/public/mobile/properties/${encodeURIComponent(String(id))}/texts`, rest);
}

export interface PublishMobilePropertyInput {
  id: string;
  /**
   * @maxItems 100
   */
  selections: {
    portalId: string;
    enabled: boolean;
  }[];
  /**
   * @maxItems 10
   */
  extras?: {
    id: string;
    enabled: boolean;
  }[];
}
export interface PublishMobilePropertyOutput {
  results: {
    portalId: string;
    name: string;
    queued: boolean;
    message: string | null;
  }[];
  extras: {
    id: string;
    name: string;
    saved: boolean;
    message: string;
  }[];
}
/** Publică anunțul pe site și trimite bifele de portaluri în coada de publicare, ca butonul „Publică” de pe site. */
export function publishMobileProperty(input: PublishMobilePropertyInput): Promise<PublishMobilePropertyOutput> {
  const { id, ...rest } = input;
  return api.post<PublishMobilePropertyOutput>(`/api/public/mobile/properties/${encodeURIComponent(String(id))}/portals`, rest);
}

export interface ReassignMobilePropertyInput {
  id: string;
  agentId: string;
}
export interface ReassignMobilePropertyOutput {
  done: boolean;
  message: string;
  warnings: string[];
}
/** Schimbă agentul responsabil, cu regulile site-ului. */
export function reassignMobileProperty(input: ReassignMobilePropertyInput): Promise<ReassignMobilePropertyOutput> {
  const { id, ...rest } = input;
  return api.post<ReassignMobilePropertyOutput>(`/api/public/mobile/properties/${encodeURIComponent(String(id))}/agent`, rest);
}

export interface RedeemMobileGoogleSignInInput {
  secret: string;
  code: string;
}
export interface RedeemMobileGoogleSignInOutput {
  accessToken: string | null;
  refreshToken: string | null;
  message: string | null;
  canRetry: boolean;
}
/** Intrarea cu Google prin pagina Habitoo: telefonul care a pornit cererea ridică o singură dată sesiunea, cu secretul lui și cu codul din link sau cu cel scurt. Fără cont încă, deci fără token; cel mult 5 încercări greșite pe cerere. */
export function redeemMobileGoogleSignIn(input: RedeemMobileGoogleSignInInput): Promise<RedeemMobileGoogleSignInOutput> {
  return api.post<RedeemMobileGoogleSignInOutput>(`/api/public/mobile/google-sign-in`, input);
}

export interface RefreshMobileStudioItemInput {
  id: string;
}
export interface RefreshMobileStudioItemOutput {
  item: {
    id: string;
    kind: string;
    kindLabel: string;
    video: boolean;
    prompt: string;
    running: boolean;
    done: boolean;
    statusLabel: string;
    tone: string;
    error: string | null;
    date: string;
    mine: boolean;
    canDelete: boolean;
    outputUrl: string | null;
    sourceUrl: string | null;
    compare: boolean;
  };
}
/** Starea unei generări Studio AI; cât rulează un video, întreabă furnizorul și salvează rezultatul, ca pe site. */
export function refreshMobileStudioItem(input: RefreshMobileStudioItemInput): Promise<RefreshMobileStudioItemOutput> {
  const { id, ...rest } = input;
  return api.post<RefreshMobileStudioItemOutput>(`/api/public/mobile/studio/${encodeURIComponent(String(id))}`, rest);
}

export interface RemoveMobileActivityInput {
  id: string;
}
export interface RemoveMobileActivityOutput {
  id: string;
}
/** Șterge o activitate pe care agentul o vede. */
export function removeMobileActivity(input: RemoveMobileActivityInput): Promise<RemoveMobileActivityOutput> {
  const { id, ...rest } = input;
  return api.delete<RemoveMobileActivityOutput>(`/api/public/mobile/activities/${encodeURIComponent(String(id))}` + "?input=" + encodeURIComponent(JSON.stringify(rest)));
}

export interface RemoveMobileLeadInput {
  id: string;
}
export interface RemoveMobileLeadOutput {
  removed: boolean;
}
/** Șterge lead-ul după regulile CRM (ștergere recuperabilă de superadmin). */
export function removeMobileLead(input: RemoveMobileLeadInput): Promise<RemoveMobileLeadOutput> {
  const { id, ...rest } = input;
  return api.delete<RemoveMobileLeadOutput>(`/api/public/mobile/leads/${encodeURIComponent(String(id))}` + "?input=" + encodeURIComponent(JSON.stringify(rest)));
}

export interface RemoveMobilePropertyDocumentInput {
  id: string;
  docId: string;
}
export interface RemoveMobilePropertyDocumentOutput {
  documents: {
    id: string;
    name: string;
    detail: string;
  }[];
  emptyTitle: string;
  emptyNote: string;
}
/** Șterge definitiv un document al proprietății. */
export function removeMobilePropertyDocument(input: RemoveMobilePropertyDocumentInput): Promise<RemoveMobilePropertyDocumentOutput> {
  const { id, docId, ...rest } = input;
  return api.delete<RemoveMobilePropertyDocumentOutput>(`/api/public/mobile/properties/${encodeURIComponent(String(id))}/documents/${encodeURIComponent(String(docId))}` + "?input=" + encodeURIComponent(JSON.stringify(rest)));
}

export interface RemoveMobilePropertyPhotoInput {
  id: string;
  photoId: string;
}
export interface RemoveMobilePropertyPhotoOutput {
  photos: {
    id: string;
    url: string | null;
    cover: boolean;
  }[];
}
/** Șterge o poză din galerie și renumerotează restul. */
export function removeMobilePropertyPhoto(input: RemoveMobilePropertyPhotoInput): Promise<RemoveMobilePropertyPhotoOutput> {
  const { id, photoId, ...rest } = input;
  return api.delete<RemoveMobilePropertyPhotoOutput>(`/api/public/mobile/properties/${encodeURIComponent(String(id))}/photos/${encodeURIComponent(String(photoId))}` + "?input=" + encodeURIComponent(JSON.stringify(rest)));
}

export interface ReplyMobilePlatformTicketInput {
  id: string;
  requestId: string;
  body: string;
}
export interface ReplyMobilePlatformTicketOutput {
  ticket: {
    id: string;
    subject: string;
    category: string;
    status: {
      label: string;
      tone: string;
    };
    lastMessageAt: string;
    staffReplied: boolean;
    openedBy: string;
    agency: string;
    waiting: boolean;
    createdAt: string;
    canReply: boolean;
    closedNote: string | null;
    messages: {
      id: string;
      body: string;
      at: string;
      staff: boolean;
      sender: string;
      images: string[];
    }[];
    replyMin: number;
    replyMax: number;
    statuses: {
      value: string;
      label: string;
      current: boolean;
      ask: {
        question: string;
        warning: string | null;
        confirm: string;
        busy: string;
      } | null;
    }[];
  };
  message: string;
  repeated: boolean;
}
/** Răspunsul suportului pe un tichet; utilizatorul este anunțat ca la răspunsul de pe site. Aceeași cheie trimisă de două ori nu adaugă două mesaje. Doar superadmin. */
export function replyMobilePlatformTicket(input: ReplyMobilePlatformTicketInput): Promise<ReplyMobilePlatformTicketOutput> {
  const { id, ...rest } = input;
  return api.post<ReplyMobilePlatformTicketOutput>(`/api/public/mobile/platform/tickets/${encodeURIComponent(String(id))}`, rest);
}

export interface ReplyMobileTicketInput {
  id: string;
  requestId: string;
  body: string;
  images?: number;
}
export interface ReplyMobileTicketOutput {
  ticket: {
    id: string;
    subject: string;
    category: string;
    status: {
      label: string;
      tone: string;
    };
    lastMessageAt: string;
    staffReplied: boolean;
    openedBy: string;
    createdAt: string;
    canReply: boolean;
    closedNote: string | null;
    messages: {
      id: string;
      body: string;
      at: string;
      staff: boolean;
      sender: string;
      images: string[];
    }[];
    limits: {
      subjectMin: number;
      subjectMax: number;
      bodyMin: number;
      bodyMax: number;
      replyMin: number;
      images: number;
      imageBytes: number;
      imageNote: string;
    };
  };
  message: string;
  repeated: boolean;
}
/** Răspunde pe un tichet deschis. Aceeași cheie trimisă de două ori nu adaugă două mesaje. */
export function replyMobileTicket(input: ReplyMobileTicketInput): Promise<ReplyMobileTicketOutput> {
  const { id, ...rest } = input;
  return api.post<ReplyMobileTicketOutput>(`/api/public/mobile/tickets/${encodeURIComponent(String(id))}`, rest);
}

export interface ReportMobileCollaborationProposalInput {
  id: string;
  reason: string;
  details?: string;
  requestId: string;
}
export interface ReportMobileCollaborationProposalOutput {
  ticketId: string;
  message: string;
  repeated: boolean;
}
/** Raportează propunerea echipei Habitoo, ca tichet cu motivul ales și legătura spre propunere. Aceeași cheie trimisă de două ori deschide un singur tichet. */
export function reportMobileCollaborationProposal(input: ReportMobileCollaborationProposalInput): Promise<ReportMobileCollaborationProposalOutput> {
  const { id, ...rest } = input;
  return api.post<ReportMobileCollaborationProposalOutput>(`/api/public/mobile/collaboration/proposals/${encodeURIComponent(String(id))}/report`, rest);
}

export interface RequestMobileAccountDeletionInput {
  requestId: string;
  password?: string;
  reauthToken?: string;
  agencyName?: string;
  confirmed: true;
}
export interface RequestMobileAccountDeletionOutput {
  done: boolean;
  title: string | null;
  message: string;
}
/** Cere ștergerea contului celui conectat, cu parola scrisă din nou sau, la contul fără parolă, cu o intrare cu Google făcută din nou. Accesul se închide pe loc; datele se șterg la termen. */
export function requestMobileAccountDeletion(input: RequestMobileAccountDeletionInput): Promise<RequestMobileAccountDeletionOutput> {
  return api.post<RequestMobileAccountDeletionOutput>(`/api/public/mobile/account-deletion`, input);
}

export interface RequestMobileDevelopmentStoriaInput {
  id: string;
  withdraw: boolean;
  confirm?: boolean;
}
export interface RequestMobileDevelopmentStoriaOutput {
  started: boolean;
  message: string;
}
/** Înscrie publicarea sau retragerea ansamblului pe contul de dezvoltator Storia. */
export function requestMobileDevelopmentStoria(input: RequestMobileDevelopmentStoriaInput): Promise<RequestMobileDevelopmentStoriaOutput> {
  const { id, ...rest } = input;
  return api.post<RequestMobileDevelopmentStoriaOutput>(`/api/public/mobile/developments/${encodeURIComponent(String(id))}/storia`, rest);
}

export interface RerunMobileAcpInput {
  id: string;
}
export interface RerunMobileAcpOutput {
  ok: boolean;
  message: string;
}
/** Recalculează analiza, păstrând deciziile manuale, după regulile site-ului. */
export function rerunMobileAcp(input: RerunMobileAcpInput): Promise<RerunMobileAcpOutput> {
  const { id, ...rest } = input;
  return api.post<RerunMobileAcpOutput>(`/api/public/mobile/acp/${encodeURIComponent(String(id))}`, rest);
}

export interface RestoreMobilePlatformDeletedInput {
  kind: "properties" | "leads";
  id: string;
  confirmed?: boolean;
}
export interface RestoreMobilePlatformDeletedOutput {
  done: boolean;
  message: string;
}
/** Restabilește un anunț sau un lead șters, cu aceleași funcții ale bazei de date ca pe site; anunțul nu se republică pe portaluri. Cere `confirmed`. Doar superadmin. */
export function restoreMobilePlatformDeleted(input: RestoreMobilePlatformDeletedInput): Promise<RestoreMobilePlatformDeletedOutput> {
  return api.post<RestoreMobilePlatformDeletedOutput>(`/api/public/mobile/platform/deleted`, input);
}

export interface ResumeMobileDevelopmentPortalInput {
  id: string;
  portalKey: string;
  confirm: boolean;
}
export interface ResumeMobileDevelopmentPortalOutput {
  started: boolean;
  message: string;
}
/** Reia unitățile rămase pe un portal deja bifat, după confirmare; unitățile bifate nu se retrimit. */
export function resumeMobileDevelopmentPortal(input: ResumeMobileDevelopmentPortalInput): Promise<ResumeMobileDevelopmentPortalOutput> {
  const { id, ...rest } = input;
  return api.post<ResumeMobileDevelopmentPortalOutput>(`/api/public/mobile/developments/${encodeURIComponent(String(id))}/portals/resume`, rest);
}

export interface ResyncMobileDevelopmentsInput {
  mode: "check" | "start";
  confirm?: boolean;
}
export interface ResyncMobileDevelopmentsOutput {
  started: boolean;
  description: string;
  message: string | null;
  rows: {
    id: string;
    name: string;
    lines: {
      label: string;
      value: string;
    }[];
  }[];
  warning: string | null;
  question: string;
  canStart: boolean;
}
/** Resincronizarea ansamblurilor: verificarea doar numără, pornirea cere confirmare și folosește cozile existente. */
export function resyncMobileDevelopments(input: ResyncMobileDevelopmentsInput): Promise<ResyncMobileDevelopmentsOutput> {
  return api.post<ResyncMobileDevelopmentsOutput>(`/api/public/mobile/developments/resync`, input);
}

export interface ReviewMobileAcpComparablesInput {
  id: string;
}
export interface ReviewMobileAcpComparablesOutput {
  ok: boolean;
  message: string;
}
/** Verificarea AI a comparabilelor folosite, cu regula și costul de pe site; o cerere repetată nu consumă a doua oară. */
export function reviewMobileAcpComparables(input: ReviewMobileAcpComparablesInput): Promise<ReviewMobileAcpComparablesOutput> {
  const { id, ...rest } = input;
  return api.post<ReviewMobileAcpComparablesOutput>(`/api/public/mobile/acp/${encodeURIComponent(String(id))}/review`, rest);
}

export interface RevokeMobileCollaboratorLinkInput {
  id: string;
  code: string;
}
export interface RevokeMobileCollaboratorLinkOutput {
  done: boolean;
  message: string;
}
/** Dezactivează codul linkului neutru. */
export function revokeMobileCollaboratorLink(input: RevokeMobileCollaboratorLinkInput): Promise<RevokeMobileCollaboratorLinkOutput> {
  const { id, ...rest } = input;
  return api.delete<RevokeMobileCollaboratorLinkOutput>(`/api/public/mobile/properties/${encodeURIComponent(String(id))}/collaborator-link` + "?input=" + encodeURIComponent(JSON.stringify(rest)));
}

export interface RewriteMobilePromotionTextInput {
  id: string;
  network: "facebook" | "instagram" | "whatsapp";
}
export interface RewriteMobilePromotionTextOutput {
  text: string;
}
/** „Generează alt text” pentru o rețea; întoarce doar propunerea. */
export function rewriteMobilePromotionText(input: RewriteMobilePromotionTextInput): Promise<RewriteMobilePromotionTextOutput> {
  const { id, ...rest } = input;
  return api.post<RewriteMobilePromotionTextOutput>(`/api/public/mobile/properties/${encodeURIComponent(String(id))}/promotion`, rest);
}

export interface SaveMobileAgencySettingsInput {
  values?: {
    name?: string;
    legalRepresentative?: string;
    legalRepresentativeTitle?: string;
    phone?: string;
    email?: string;
    city?: string;
    postalCode?: string;
    publicDescription?: string;
  };
  /**
   * @maxItems 3
   */
  series?: {
    kind: "commission" | "viewing" | "exclusive_representation";
    series: string;
    nextNumber: number;
  }[];
  logoPath?: string;
}
export interface SaveMobileAgencySettingsOutput {
  settings: {
    canEdit: boolean;
    readOnlyNote: string | null;
    groups: {
      title: string;
      description: string;
      lines: {
        label: string;
        value: string;
      }[];
      fields: {
        key: string;
        label: string;
        value: string;
        keyboard: string;
        multiline: boolean;
        placeholder: string | null;
      }[];
    }[];
    logo: {
      url: string | null;
      note: string;
    };
    seriesTitle: string;
    series: {
      kind: string;
      label: string;
      series: string;
      nextNumber: number;
      next: string;
    }[];
    plan: {
      label: string;
      value: string;
      note: string;
    };
    webNote: string;
  };
  message: string;
}
/** Salvează câmpurile schimbate, sigla încărcată și seriile schimbate, cu validările de pe site; drepturile din baza de date decid. */
export function saveMobileAgencySettings(input: SaveMobileAgencySettingsInput = {}): Promise<SaveMobileAgencySettingsOutput> {
  return api.post<SaveMobileAgencySettingsOutput>(`/api/public/mobile/agency-settings`, input);
}

export interface SaveMobileAutofillInput {
  id: string;
  values: {
    [k: string]: string | number | boolean | string[] | undefined;
  };
  /**
   * @maxItems 80
   */
  overrides: string[];
}
export interface SaveMobileAutofillOutput {
  saved: string[];
  refused: string[];
}
/** Scrie în anunț valorile bifate de agent dintr-o propunere. Fiecare este verificată din nou după nomenclator; un câmp completat între timp rămâne neatins dacă nu a fost confirmat ca înlocuire. */
export function saveMobileAutofill(input: SaveMobileAutofillInput): Promise<SaveMobileAutofillOutput> {
  const { id, ...rest } = input;
  return api.patch<SaveMobileAutofillOutput>(`/api/public/mobile/properties/${encodeURIComponent(String(id))}/autofill`, rest);
}

export interface SaveMobileCommissionInput {
  id?: string;
  key?: string;
  values: {
    agentId: string;
    transactionDate: string;
    transactionKind: "sale" | "rent";
    propertyType: string;
    propertyId: string | null;
    contactId: string | null;
    locationText: string;
    transactionValue: string;
    agencyCommission: string;
    agentAmount: string;
    currency: "EUR" | "RON";
    payer: "buyer" | "seller" | "owner" | "tenant";
    status: "pending" | "collected" | "cancelled";
    collectedAt: string | "";
    notes: string;
  };
}
export interface SaveMobileCommissionOutput {
  id: string;
  message: string;
  repeated: boolean;
}
/** Adaugă sau modifică un comision după regulile site-ului; aceeași cheie trimisă de două ori nu creează două comisioane. */
export function saveMobileCommission(input: SaveMobileCommissionInput): Promise<SaveMobileCommissionOutput> {
  return api.post<SaveMobileCommissionOutput>(`/api/public/mobile/commissions`, input);
}

export interface SaveMobileDevelopmentPortalsInput {
  id: string;
  /**
   * @minItems 1
   * @maxItems 100
   */
  changes: {
    portalKey: string;
    enabled: boolean;
  }[];
  confirmed?: boolean;
}
export interface SaveMobileDevelopmentPortalsOutput {
  saved: boolean;
  message: string | null;
  question: string | null;
}
/** Salvează bifele schimbate ale ansamblului; o retragere întoarce întâi întrebarea de confirmat. */
export function saveMobileDevelopmentPortals(input: SaveMobileDevelopmentPortalsInput): Promise<SaveMobileDevelopmentPortalsOutput> {
  const { id, ...rest } = input;
  return api.post<SaveMobileDevelopmentPortalsOutput>(`/api/public/mobile/developments/${encodeURIComponent(String(id))}/portals`, rest);
}

export interface SaveMobileGoalInput {
  id?: string;
  key?: string;
  metric: string;
  target: string;
  period: string;
  userId: string | "";
  progress?: string;
}
export interface SaveMobileGoalOutput {
  id: string;
  message: string;
  repeated: boolean;
}
/** Creează sau modifică un obiectiv; doar administratorul agenției. Aceeași cheie trimisă de două ori nu creează două obiective. */
export function saveMobileGoal(input: SaveMobileGoalInput): Promise<SaveMobileGoalOutput> {
  return api.post<SaveMobileGoalOutput>(`/api/public/mobile/goals`, input);
}

export interface SaveMobileHabiLookInput {
  kind: "look" | "standard" | "later";
  m?: "cls" | "cas" | "blc" | "rot" | "pis" | "ast";
  c?: "aur" | "vio" | "alb" | "tur" | "ver" | "cor" | "roz" | "gri";
  f?: "d" | "l";
  first?: boolean;
  name?: string | null;
}
export interface SaveMobileHabiLookOutput {
  m: string;
  c: string;
  f: string;
  asked: boolean;
  name?: string;
}
/** Salvează cum arată Habi pentru utilizatorul conectat: o alegere din listă, standard sau „mai târziu”; opțional, și numele lui. */
export function saveMobileHabiLook(input: SaveMobileHabiLookInput): Promise<SaveMobileHabiLookOutput> {
  return api.post<SaveMobileHabiLookOutput>(`/api/public/mobile/habi-look`, input);
}

export interface SaveMobileOwnerReportSettingInput {
  id: string;
  enabled: boolean;
}
export interface SaveMobileOwnerReportSettingOutput {
  done: boolean;
  message: string;
}
/** Pornește sau oprește raportul lunar pentru proprietar. */
export function saveMobileOwnerReportSetting(input: SaveMobileOwnerReportSettingInput): Promise<SaveMobileOwnerReportSettingOutput> {
  const { id, ...rest } = input;
  return api.put<SaveMobileOwnerReportSettingOutput>(`/api/public/mobile/properties/${encodeURIComponent(String(id))}/owner-report`, rest);
}

export interface SaveMobilePropertyTextsInput {
  id: string;
  title: string;
  description: string;
}
export interface SaveMobilePropertyTextsOutput {
  id: string;
  title: string;
  description: string;
}
/** Salvează titlul și descrierea aprobate de agent; restul anunțului rămâne neschimbat. */
export function saveMobilePropertyTexts(input: SaveMobilePropertyTextsInput): Promise<SaveMobilePropertyTextsOutput> {
  const { id, ...rest } = input;
  return api.patch<SaveMobilePropertyTextsOutput>(`/api/public/mobile/properties/${encodeURIComponent(String(id))}/texts`, rest);
}

export interface ScanMobileContractIdentityInput {
  contactId?: string;
  /**
   * @maxItems 2
   */
  images: {
    contentType: string;
    base64: string;
  }[];
  certificate?: {
    contentType: string;
    base64: string;
  };
  docType?: "ci" | "cei" | "pasaport" | "permis_sedere" | "altul";
}
export interface ScanMobileContractIdentityOutput {
  read: boolean;
  message: string | null;
  values: {
    fullName?: string;
    cnp?: string;
    idSeries?: string;
    idNumber?: string;
    idIssuer?: string;
    idIssuedOn?: string;
    birthDate?: string;
    address?: string;
    citizenship?: string;
  };
  docType: ("ci" | "cei" | "pasaport" | "permis_sedere" | "altul" | "__unknown__") | null;
  addressSource: ("act" | "certificat_domiciliu" | "manual" | "__unknown__") | null;
  verified: string[];
  pending: {
    field: string;
    reasons: string[];
  }[];
  warnings: string[];
  needsAddress: boolean;
  needsAddressNote: string | null;
}
/** Citește actul de identitate din fotografii, cu aceeași citire ca pe site. Fotografiile rămân doar în memoria cererii; nimic nu se salvează. */
export function scanMobileContractIdentity(input: ScanMobileContractIdentityInput): Promise<ScanMobileContractIdentityOutput> {
  return api.post<ScanMobileContractIdentityOutput>(`/api/public/mobile/contract-form/identity-scan`, input).then((data) => _knownEnums(data, {"props":{"docType":{"anyOf":{"string":{"enum":["ci","cei","pasaport","permis_sedere","altul"]}}},"addressSource":{"anyOf":{"string":{"enum":["act","certificat_domiciliu","manual"]}}}}}) as ScanMobileContractIdentityOutput);
}

export interface ScheduleMobilePortalPublishInput {
  id: string;
  portalId: string;
  date: string;
  time: string;
}
export interface ScheduleMobilePortalPublishOutput {
  done: boolean;
  message: string;
}
/** Programează publicarea anunțului pe un portal, la data și ora României; o programare existentă se mută la ora nouă. */
export function scheduleMobilePortalPublish(input: ScheduleMobilePortalPublishInput): Promise<ScheduleMobilePortalPublishOutput> {
  const { id, ...rest } = input;
  return api.post<ScheduleMobilePortalPublishOutput>(`/api/public/mobile/properties/${encodeURIComponent(String(id))}/portals/schedule`, rest);
}

export interface SearchMobileArgusListingsInput {
  page?: number;
  transaction?: "sale" | "rent";
  propertyType?: number;
  /**
   * @maxItems 5
   */
  rooms?: number[];
  priceMin?: number;
  priceMax?: number;
  surfaceMin?: number;
  surfaceMax?: number;
  countyId?: number;
  cityId?: number;
  /**
   * @maxItems 200
   */
  areaIds?: number[];
  listedBy?: "owner" | "all";
}
export interface SearchMobileArgusListingsOutput {
  listings: {
    id: string;
    title: string;
    price: number | null;
    currency: string;
    rooms: number | null;
    surface: number | null;
    yearBuilt: number | null;
    floor: string | null;
    place: string | null;
    sourceName: string | null;
    url: string | null;
    date: string | null;
    listedByLabel: string | null;
    transactionLabel: string | null;
    propertyTypeLabel: string | null;
    hasImage: boolean;
  }[];
  total: number;
  page: number;
  hasMore: boolean;
}
/** Căutare live la Argus cu filtrele filei de pe site; implicit doar anunțuri de la proprietari. Rezultatele nu se salvează și nu conțin telefoane. */
export function searchMobileArgusListings(input: SearchMobileArgusListingsInput = {}): Promise<SearchMobileArgusListingsOutput> {
  return api.get<SearchMobileArgusListingsOutput>(`/api/public/mobile/argus/search` + "?input=" + encodeURIComponent(JSON.stringify(input)));
}

export interface SearchMobileLocalitiesInput {
  q: string;
}
export interface SearchMobileLocalitiesOutput {
  localities: {
    name: string;
    county: string;
    sirutaCode: number | null;
    uatSirutaCode: number | null;
    countySirutaCode: number | null;
    label: string;
  }[];
}
/** Localități din nomenclatorul oficial, pentru adresa unei proprietăți. */
export function searchMobileLocalities(input: SearchMobileLocalitiesInput): Promise<SearchMobileLocalitiesOutput> {
  return api.get<SearchMobileLocalitiesOutput>(`/api/public/mobile/localities` + "?input=" + encodeURIComponent(JSON.stringify(input)));
}

export interface SendMobileContractForSignatureInput {
  id: string;
  /**
   * @minItems 1
   * @maxItems 6
   */
  partyIds: string[];
}
export interface SendMobileContractForSignatureOutput {
  links: {
    partyId: string;
    fullName: string;
    email: string | null;
    url: string;
  }[];
}
/** Trimite contractul la semnat părților alese, cu verificările de pe site (un contract bilingv cere traducerea verificată), și întoarce linkul fiecărui semnatar. */
export function sendMobileContractForSignature(input: SendMobileContractForSignatureInput): Promise<SendMobileContractForSignatureOutput> {
  const { id, ...rest } = input;
  return api.post<SendMobileContractForSignatureOutput>(`/api/public/mobile/contracts/${encodeURIComponent(String(id))}/send`, rest);
}

export interface SendMobileHabiMessageInput {
  propertyId?: string | null;
  leadId?: string | null;
  contactId?: string | null;
  home?: boolean;
  message: string;
  conversationId?: string | null;
  newConversationId?: string | null;
}
export interface SendMobileHabiMessageOutput {
  entries: {
    content: string;
    warnings: string[];
    note: string | null;
    copyable: boolean;
  }[];
  conversationId: string | null;
  approval: {
    source: "crm" | "manager" | "__unknown__";
    runId: string;
    badge: string;
    title: string;
    entity: string | null;
    precondition: string | null;
    changes: {
      label: string;
      from: string | null;
      to: string;
    }[];
    assignee: string | null;
    dueAt: string | null;
    reason: string | null;
    warnings: string[];
  } | null;
  approvalTouched: boolean;
  error: string | null;
  opens: ("property_check" | "__unknown__") | null;
}
/** Un mesaj către Habi, rutat ca pe site (conversație, agent CRM, plan sau text de marketing). O acțiune propusă se execută doar după aprobare. */
export function sendMobileHabiMessage(input: SendMobileHabiMessageInput): Promise<SendMobileHabiMessageOutput> {
  return api.post<SendMobileHabiMessageOutput>(`/api/public/mobile/habi`, input).then((data) => _knownEnums(data, {"props":{"approval":{"anyOf":{"object":{"props":{"source":{"enum":["crm","manager"]}}}}},"opens":{"anyOf":{"string":{"enum":["property_check"]}}}}}) as SendMobileHabiMessageOutput);
}

export interface SendMobilePropertyOfferInput {
  id: string;
  kind: "client" | "collaborator";
  channel: "whatsapp" | "email" | "sms" | "copy";
  recipient: string;
  message: string;
  sendKey: string;
  contactId?: string | null;
  leadId?: string | null;
  code?: string;
  agentId?: string | null;
  recipientName?: string;
}
export interface SendMobilePropertyOfferOutput {
  done: boolean;
  message: string;
}
/** Înregistrează oferta trimisă; pe e-mail o trimite serverul, ca pe site. */
export function sendMobilePropertyOffer(input: SendMobilePropertyOfferInput): Promise<SendMobilePropertyOfferOutput> {
  const { id, ...rest } = input;
  return api.post<SendMobilePropertyOfferOutput>(`/api/public/mobile/properties/${encodeURIComponent(String(id))}/offer`, rest);
}

export interface SendMobilePropertyPortalInput {
  id: string;
  portalId: string;
  action: "publish_now" | "resend";
}
export interface SendMobilePropertyPortalOutput {
  done: boolean;
  message: string;
}
/** „Publică acum” pe o programare sau „Retrimite” pe un anunț refuzat: trimite anunțul în coada de publicare pentru un singur portal. */
export function sendMobilePropertyPortal(input: SendMobilePropertyPortalInput): Promise<SendMobilePropertyPortalOutput> {
  const { id, ...rest } = input;
  return api.put<SendMobilePropertyPortalOutput>(`/api/public/mobile/properties/${encodeURIComponent(String(id))}/portals/schedule`, rest);
}

export interface SendMobileWhatsappTextInput {
  contactId?: string;
  leadId?: string;
  phone?: string;
  text: string;
}
export interface SendMobileWhatsappTextOutput {
  connected: boolean;
  viaQr: boolean;
  phone: string | null;
  unread: number;
  canWrite: boolean;
  notice: string | null;
  messages: {
    id: string;
    mine: boolean;
    text: string;
    template: string | null;
    fromPhone: boolean;
    status: "pending" | "sent" | "delivered" | "read" | "failed" | "__unknown__";
    at: string | null;
    error: string | null;
  }[];
}
/** Trimite un mesaj text de pe numărul agentului, cu aceleași limite ca pe site; întoarce conversația la zi. */
export function sendMobileWhatsappText(input: SendMobileWhatsappTextInput): Promise<SendMobileWhatsappTextOutput> {
  return api.post<SendMobileWhatsappTextOutput>(`/api/public/mobile/whatsapp/thread`, input).then((data) => _knownEnums(data, {"props":{"messages":{"items":{"props":{"status":{"enum":["pending","sent","delivered","read","failed"]}}}}}}) as SendMobileWhatsappTextOutput);
}

export interface SetMobileAcpComparableInput {
  id: string;
  key: string;
  override: "include" | "exclude" | "auto";
}
export interface SetMobileAcpComparableOutput {
  ok: boolean;
  message: string;
}
/** Include, exclude sau readuce la automat un comparabil, apoi recalculează analiza. */
export function setMobileAcpComparable(input: SetMobileAcpComparableInput): Promise<SetMobileAcpComparableOutput> {
  const { id, ...rest } = input;
  return api.post<SetMobileAcpComparableOutput>(`/api/public/mobile/acp/${encodeURIComponent(String(id))}/comparable`, rest);
}

export interface SetMobileAgencyPortalInput {
  id: string;
  action: "activate" | "request" | "cancel_request" | "deactivate";
  consent?: boolean;
  confirmed?: boolean;
}
export interface SetMobileAgencyPortalOutput {
  message: string;
  portal: {
    id: string;
    name: string;
    logos: string[];
    stateLabel: string;
    stateTone: "good" | "waiting" | "bad" | "quiet" | "__unknown__";
    kind: "direct" | "confirmation" | "notice" | "site" | "__unknown__";
    hint: string | null;
    blocks: {
      title: string | null;
      text: string;
      tone: "plain" | "bad" | "warn" | "__unknown__";
    }[];
    steps: {
      title: string;
      detail: string;
      done: boolean;
    }[];
    rules: {
      label: string;
      text: string;
    }[];
    consent: string | null;
    missing: string[];
    figures: string | null;
    actions: {
      id: "activate" | "request" | "cancel_request" | "deactivate" | "__unknown__";
      label: string;
      style: "primary" | "plain" | "danger" | "__unknown__";
      question: string | null;
      questionDetail: string | null;
      confirmLabel: string | null;
      needsConsent: boolean;
      disabled: string | null;
    }[];
    links: {
      label: string;
      url: string;
    }[];
  };
}
/** Activează pe loc un portal cu activare directă, trimite sau anulează cererea unui portal cu confirmare ori cerere, sau dezactivează portalul după confirmare. */
export function setMobileAgencyPortal(input: SetMobileAgencyPortalInput): Promise<SetMobileAgencyPortalOutput> {
  const { id, ...rest } = input;
  return api.post<SetMobileAgencyPortalOutput>(`/api/public/mobile/portals/${encodeURIComponent(String(id))}`, rest).then((data) => _knownEnums(data, {"props":{"portal":{"props":{"stateTone":{"enum":["good","waiting","bad","quiet"]},"kind":{"enum":["direct","confirmation","notice","site"]},"blocks":{"items":{"props":{"tone":{"enum":["plain","bad","warn"]}}}},"actions":{"items":{"props":{"id":{"enum":["activate","request","cancel_request","deactivate"]},"style":{"enum":["primary","plain","danger"]}}}}}}}}) as SetMobileAgencyPortalOutput);
}

export interface SetMobileAiConsentInput {
  accept: boolean;
  version: string;
}
export interface SetMobileAiConsentOutput {
  required: boolean;
  accepted: boolean;
  version: string;
  status: string;
  title: string;
  intro: string;
  sections: {
    title: string;
    lines: string[];
  }[];
  providersTitle: string;
  providers: {
    name: string;
    receives: string;
  }[];
  accept: string;
  decline: string;
  withdraw: string;
  privacyLabel: string;
  privacyUrl: string;
}
/** Dă sau retrage acordul pentru AI al celui conectat. Acceptul este valabil numai pentru versiunea de azi a textului. */
export function setMobileAiConsent(input: SetMobileAiConsentInput): Promise<SetMobileAiConsentOutput> {
  return api.post<SetMobileAiConsentOutput>(`/api/public/mobile/ai-consent`, input);
}

export interface SetMobileCollaborationBlockInput {
  id: string;
  blocked: boolean;
}
export interface SetMobileCollaborationBlockOutput {
  id: string;
  propertyTitle: string;
  propertyCity: string | null;
  propertyPrice: number | null;
  propertyCurrency: string;
  commissionPercent: number | null;
  status: "pending" | "accepted" | "viewing" | "declined" | "closed" | "__unknown__";
  statusLabel: string;
  statusTone: "info" | "success" | "primary" | "danger" | "neutral" | "__unknown__";
  clientLabel: string;
  message: string | null;
  createdAt: string;
  updatedAt: string;
  ownerAgencyName: string;
  requesterAgencyName: string;
  requesterAgentName: string | null;
  direction: "outgoing" | "incoming" | "__unknown__";
  messageCount: number;
  photoUrl: string | null;
  messages: {
    id: string;
    body: string;
    createdAt: string;
    senderName: string | null;
    agencyName: string;
    mine: boolean;
  }[];
  canChangeStatus: boolean;
  statuses: {
    value: "pending" | "accepted" | "viewing" | "declined" | "closed" | "__unknown__";
    label: string;
  }[];
  moderation?: {
    blocked: boolean;
    blockedByMyAgency: boolean;
    canBlock: boolean;
    canUnblock: boolean;
    agencyName: string;
    notice: string | null;
    blockNote?: string | null;
    reasons: {
      value: string;
      label: string;
    }[];
    detailsMax: number;
  };
}
/** Blochează sau deblochează cealaltă agenție a propunerii (numai administratorul agenției); întoarce discuția la zi. */
export function setMobileCollaborationBlock(input: SetMobileCollaborationBlockInput): Promise<SetMobileCollaborationBlockOutput> {
  const { id, ...rest } = input;
  return api.post<SetMobileCollaborationBlockOutput>(`/api/public/mobile/collaboration/proposals/${encodeURIComponent(String(id))}/block`, rest).then((data) => _knownEnums(data, {"props":{"status":{"enum":["pending","accepted","viewing","declined","closed"]},"statusTone":{"enum":["info","success","primary","danger","neutral"]},"direction":{"enum":["outgoing","incoming"]},"statuses":{"items":{"props":{"value":{"enum":["pending","accepted","viewing","declined","closed"]}}}}}}) as SetMobileCollaborationBlockOutput);
}

export interface SetMobileCollaborationProposalStatusInput {
  id: string;
  status: "pending" | "accepted" | "viewing" | "declined" | "closed";
}
export interface SetMobileCollaborationProposalStatusOutput {
  id: string;
  propertyTitle: string;
  propertyCity: string | null;
  propertyPrice: number | null;
  propertyCurrency: string;
  commissionPercent: number | null;
  status: "pending" | "accepted" | "viewing" | "declined" | "closed" | "__unknown__";
  statusLabel: string;
  statusTone: "info" | "success" | "primary" | "danger" | "neutral" | "__unknown__";
  clientLabel: string;
  message: string | null;
  createdAt: string;
  updatedAt: string;
  ownerAgencyName: string;
  requesterAgencyName: string;
  requesterAgentName: string | null;
  direction: "outgoing" | "incoming" | "__unknown__";
  messageCount: number;
  photoUrl: string | null;
  messages: {
    id: string;
    body: string;
    createdAt: string;
    senderName: string | null;
    agencyName: string;
    mine: boolean;
  }[];
  canChangeStatus: boolean;
  statuses: {
    value: "pending" | "accepted" | "viewing" | "declined" | "closed" | "__unknown__";
    label: string;
  }[];
  moderation?: {
    blocked: boolean;
    blockedByMyAgency: boolean;
    canBlock: boolean;
    canUnblock: boolean;
    agencyName: string;
    notice: string | null;
    blockNote?: string | null;
    reasons: {
      value: string;
      label: string;
    }[];
    detailsMax: number;
  };
}
/** Schimbă starea propunerii, după regulile de pe site; întoarce propunerea la zi. */
export function setMobileCollaborationProposalStatus(input: SetMobileCollaborationProposalStatusInput): Promise<SetMobileCollaborationProposalStatusOutput> {
  const { id, ...rest } = input;
  return api.post<SetMobileCollaborationProposalStatusOutput>(`/api/public/mobile/collaboration/proposals/${encodeURIComponent(String(id))}/status`, rest).then((data) => _knownEnums(data, {"props":{"status":{"enum":["pending","accepted","viewing","declined","closed"]},"statusTone":{"enum":["info","success","primary","danger","neutral"]},"direction":{"enum":["outgoing","incoming"]},"statuses":{"items":{"props":{"value":{"enum":["pending","accepted","viewing","declined","closed"]}}}}}}) as SetMobileCollaborationProposalStatusOutput);
}

export interface SetMobileCommissionStatusInput {
  id: string;
  status: "pending" | "collected" | "cancelled";
  collectedAt?: string | "";
}
export interface SetMobileCommissionStatusOutput {
  ok: boolean;
  message: string;
}
/** Schimbă starea unui comision pe care cel care cere îl poate modifica; data încasării rămâne doar la „Încasat”. */
export function setMobileCommissionStatus(input: SetMobileCommissionStatusInput): Promise<SetMobileCommissionStatusOutput> {
  const { id, ...rest } = input;
  return api.post<SetMobileCommissionStatusOutput>(`/api/public/mobile/commissions/${encodeURIComponent(String(id))}`, rest);
}

export interface SetMobileContractTranslationReviewInput {
  id: string;
  verified: boolean;
}
export interface SetMobileContractTranslationReviewOutput {
  verified: boolean;
  verifiedByName: string | null;
  verifiedAt: string | null;
}
/** Bifa „Am verificat traducerea” a unui contract bilingv aflat în ciornă, ca pe site. */
export function setMobileContractTranslationReview(input: SetMobileContractTranslationReviewInput): Promise<SetMobileContractTranslationReviewOutput> {
  const { id, ...rest } = input;
  return api.post<SetMobileContractTranslationReviewOutput>(`/api/public/mobile/contracts/${encodeURIComponent(String(id))}/translation-review`, rest);
}

export interface SetMobileLeadStageInput {
  id: string;
  stage: "new" | "contacted" | "qualified" | "viewing" | "offer" | "negotiation" | "transaction" | "won" | "lost";
  lostReason?: string;
}
export interface SetMobileLeadStageOutput {
  id: string;
  name: string;
  phone: string | null;
  wants: string;
  source: string;
  stage:
    | "new"
    | "contacted"
    | "qualified"
    | "viewing"
    | "offer"
    | "negotiation"
    | "transaction"
    | "won"
    | "lost"
    | "__unknown__";
  createdAt: string;
  propertyId: string | null;
  propertyTitle: string | null;
}
/** Mută lead-ul în altă etapă și scrie schimbarea în istoricul lui, ca în CRM. */
export function setMobileLeadStage(input: SetMobileLeadStageInput): Promise<SetMobileLeadStageOutput> {
  const { id, ...rest } = input;
  return api.post<SetMobileLeadStageOutput>(`/api/public/mobile/leads/${encodeURIComponent(String(id))}/stage`, rest).then((data) => _knownEnums(data, {"props":{"stage":{"enum":["new","contacted","qualified","viewing","offer","negotiation","transaction","won","lost"]}}}) as SetMobileLeadStageOutput);
}

export interface SetMobileMatchAlertStatusInput {
  id: string;
  status: "new" | "sent" | "ignored";
}
export interface SetMobileMatchAlertStatusOutput {
  id: string;
  status: "new" | "sent" | "ignored" | "__unknown__";
}
/** Marchează o potrivire ca trimisă, ignorată sau din nou nouă; „trimis” adaugă activitatea în istoricul clientului. */
export function setMobileMatchAlertStatus(input: SetMobileMatchAlertStatusInput): Promise<SetMobileMatchAlertStatusOutput> {
  const { id, ...rest } = input;
  return api.post<SetMobileMatchAlertStatusOutput>(`/api/public/mobile/match-alerts/${encodeURIComponent(String(id))}`, rest).then((data) => _knownEnums(data, {"props":{"status":{"enum":["new","sent","ignored"]}}}) as SetMobileMatchAlertStatusOutput);
}

export interface SetMobilePlatformTicketStatusInput {
  id: string;
  status: "open" | "in_progress" | "resolved" | "closed";
}
export interface SetMobilePlatformTicketStatusOutput {
  done: boolean;
  message: string;
  ticket: {
    id: string;
    subject: string;
    category: string;
    status: {
      label: string;
      tone: string;
    };
    lastMessageAt: string;
    staffReplied: boolean;
    openedBy: string;
    agency: string;
    waiting: boolean;
    createdAt: string;
    canReply: boolean;
    closedNote: string | null;
    messages: {
      id: string;
      body: string;
      at: string;
      staff: boolean;
      sender: string;
      images: string[];
    }[];
    replyMin: number;
    replyMax: number;
    statuses: {
      value: string;
      label: string;
      current: boolean;
      ask: {
        question: string;
        warning: string | null;
        confirm: string;
        busy: string;
      } | null;
    }[];
  };
}
/** Schimbă starea unui tichet, cu notificarea și jurnalul de pe site. Aceeași stare nu schimbă și nu anunță nimic. Doar superadmin. */
export function setMobilePlatformTicketStatus(input: SetMobilePlatformTicketStatusInput): Promise<SetMobilePlatformTicketStatusOutput> {
  const { id, ...rest } = input;
  return api.post<SetMobilePlatformTicketStatusOutput>(`/api/public/mobile/platform/tickets/${encodeURIComponent(String(id))}/status`, rest);
}

export interface SetMobilePlatformUserActiveInput {
  id: string;
  active: boolean;
}
export interface SetMobilePlatformUserActiveOutput {
  done: boolean;
  message: string;
  user: {
    id: string;
    name: string;
    email: string | null;
    role: string;
    agency: string;
    lastSignIn: string;
    state: {
      label: string;
      tone: string;
    };
    toggle: {
      active: boolean;
      label: string;
      ask: {
        question: string;
        warning: string | null;
        confirm: string;
        busy: string;
      };
    } | null;
  };
}
/** Dezactivează sau reactivează un cont, ca pe site, cu rând în jurnalul de audit. Nu schimbă roluri și nu atinge parole. Doar superadmin. */
export function setMobilePlatformUserActive(input: SetMobilePlatformUserActiveInput): Promise<SetMobilePlatformUserActiveOutput> {
  const { id, ...rest } = input;
  return api.post<SetMobilePlatformUserActiveOutput>(`/api/public/mobile/platform/users/${encodeURIComponent(String(id))}`, rest);
}

export interface SetMobilePropertyCoverInput {
  id: string;
  photoId: string;
}
export interface SetMobilePropertyCoverOutput {
  photos: {
    id: string;
    url: string | null;
    cover: boolean;
  }[];
}
/** Face dintr-o poză coperta anunțului: o mută prima în galerie. */
export function setMobilePropertyCover(input: SetMobilePropertyCoverInput): Promise<SetMobilePropertyCoverOutput> {
  const { id, photoId, ...rest } = input;
  return api.post<SetMobilePropertyCoverOutput>(`/api/public/mobile/properties/${encodeURIComponent(String(id))}/photos/${encodeURIComponent(String(photoId))}`, rest);
}

export interface SetMobilePropertyStatusInput {
  id: string;
  status: "draft" | "active" | "reserved" | "negotiation" | "sold" | "rented";
}
export interface SetMobilePropertyStatusOutput {
  status: "draft" | "active" | "reserved" | "negotiation" | "sold" | "rented" | "expired" | "archived" | "__unknown__";
  withdrawals: number;
}
/** Schimbă statusul unei proprietăți; „Vândut” și „Închiriat” pun retragerile de pe portaluri în coadă. */
export function setMobilePropertyStatus(input: SetMobilePropertyStatusInput): Promise<SetMobilePropertyStatusOutput> {
  const { id, ...rest } = input;
  return api.post<SetMobilePropertyStatusOutput>(`/api/public/mobile/properties/${encodeURIComponent(String(id))}/status`, rest).then((data) => _knownEnums(data, {"props":{"status":{"enum":["draft","active","reserved","negotiation","sold","rented","expired","archived"]}}}) as SetMobilePropertyStatusOutput);
}

export interface SetMobileStoriaAutoRenewInput {
  id: string;
  override: boolean | null;
}
export interface SetMobileStoriaAutoRenewOutput {
  message: string;
  storiaRenew: {
    label: string;
    value: boolean;
    note: string;
    reset: string | null;
  };
}
/** Salvează prelungirea automată Storia a anunțului (null = setarea agenției), ca bifa de pe cardul Storia de pe site. */
export function setMobileStoriaAutoRenew(input: SetMobileStoriaAutoRenewInput): Promise<SetMobileStoriaAutoRenewOutput> {
  const { id, ...rest } = input;
  return api.post<SetMobileStoriaAutoRenewOutput>(`/api/public/mobile/properties/${encodeURIComponent(String(id))}/portals/storia-renew`, rest);
}

export interface SetMobileTeamMemberActiveInput {
  id: string;
  active: boolean;
}
export interface SetMobileTeamMemberActiveOutput {
  member: {
    id: string;
    name: string;
    subtitle: string;
    email: string | null;
    phone: string | null;
    active: boolean;
    self: boolean;
    badges: {
      label: string;
      tone: string;
    }[];
    filters: string[];
    since: string;
    numbers: {
      label: string;
      value: string;
    }[];
    action: {
      activate: boolean;
      label: string;
      question: string;
      warning: string;
      confirm: string;
      busy: string;
    } | null;
    actionNote: string | null;
    webNote: string;
  };
  message: string;
}
/** Dezactivează sau reactivează un agent, cu aceleași verificări ca pe site (propriul cont, limita planului). */
export function setMobileTeamMemberActive(input: SetMobileTeamMemberActiveInput): Promise<SetMobileTeamMemberActiveOutput> {
  const { id, ...rest } = input;
  return api.post<SetMobileTeamMemberActiveOutput>(`/api/public/mobile/team/${encodeURIComponent(String(id))}`, rest);
}

export interface SetMobileViewingDoneInput {
  id: string;
  done: boolean;
}
export interface SetMobileViewingDoneOutput {
  id: string;
  done: boolean;
}
/** Bifează sau redeschide o vizionare pe care agentul o vede. */
export function setMobileViewingDone(input: SetMobileViewingDoneInput): Promise<SetMobileViewingDoneOutput> {
  const { id, ...rest } = input;
  return api.post<SetMobileViewingDoneOutput>(`/api/public/mobile/viewings/${encodeURIComponent(String(id))}`, rest);
}

export interface SetMobileWorkspaceInput {
  workspace: string;
}
export interface SetMobileWorkspaceOutput {
  canSwitchWorkspace: boolean;
  workspace: "agency" | "platform" | "__unknown__";
}
/** Trece sesiunea aplicației între agenția contului și administrarea platformei. Numai contul cu ambele roluri poate trece. */
export function setMobileWorkspace(input: SetMobileWorkspaceInput): Promise<SetMobileWorkspaceOutput> {
  return api.post<SetMobileWorkspaceOutput>(`/api/public/mobile/workspace`, input).then((data) => _knownEnums(data, {"props":{"workspace":{"enum":["agency","platform"]}}}) as SetMobileWorkspaceOutput);
}

export interface StartMobileAgencyLogoOutput {
  path: string;
  uploadUrl: string;
}
/** Pregătește încărcarea siglei agenției: întoarce adresa la care telefonul trimite fișierul JPEG; doar pentru administrator. */
export function startMobileAgencyLogo(): Promise<StartMobileAgencyLogoOutput> {
  return api.post<StartMobileAgencyLogoOutput>(`/api/public/mobile/agency-settings/logo`);
}

export interface StartMobileContractSigningInput {
  id: string;
  partyId: string;
}
export interface StartMobileContractSigningOutput {
  url: string;
}
/** „Semnează pe loc”: întoarce linkul de semnare al unei părți nesemnate, cu verificările de la „Trimite la semnat”, fără să trimită emailul cu linkul. Linkul vechi al părții nu mai este valabil. */
export function startMobileContractSigning(input: StartMobileContractSigningInput): Promise<StartMobileContractSigningOutput> {
  const { id, ...rest } = input;
  return api.post<StartMobileContractSigningOutput>(`/api/public/mobile/contracts/${encodeURIComponent(String(id))}/sign-here`, rest);
}

export interface StartMobileFloorPlanInput {
  requestId: string;
  sourcePath: string;
}
export interface StartMobileFloorPlanOutput {
  item: {
    id: string;
    running: boolean;
    done: boolean;
    statusLabel: string;
    tone: string;
    error: string | null;
    date: string;
    mine: boolean;
    canDelete: boolean;
    outputUrl: string | null;
    sourceUrl: string | null;
  };
  message: string;
}
/** Generează planul 3D din schița încărcată, cu regulile și costul de pe site; aceeași cheie de cerere nu pornește și nu costă a doua oară. */
export function startMobileFloorPlan(input: StartMobileFloorPlanInput): Promise<StartMobileFloorPlanOutput> {
  return api.post<StartMobileFloorPlanOutput>(`/api/public/mobile/floor-plans`, input);
}

export interface StartMobileFloorPlanUploadOutput {
  path: string;
  uploadUrl: string;
}
/** Pregătește încărcarea schiței pentru Floor Planner: întoarce adresa la care telefonul trimite fișierul. */
export function startMobileFloorPlanUpload(): Promise<StartMobileFloorPlanUploadOutput> {
  return api.post<StartMobileFloorPlanUploadOutput>(`/api/public/mobile/floor-plans/upload`);
}

export interface StartMobilePlatformDeletionInput {
  kind: "user" | "organization";
  id: string;
  mode: "reassign" | "delete";
  reassignToUserId?: string;
  confirmed?: boolean;
}
export interface StartMobilePlatformDeletionOutput {
  jobId: string;
  message: string;
}
/** Pornește ștergerea definitivă a unui utilizator sau a unei agenții, cu realocarea ori ștergerea datelor, prin aceeași coadă ca pe site. Cere `confirmed`. Doar superadmin. */
export function startMobilePlatformDeletion(input: StartMobilePlatformDeletionInput): Promise<StartMobilePlatformDeletionOutput> {
  return api.post<StartMobilePlatformDeletionOutput>(`/api/public/mobile/platform/deletions`, input);
}

export interface StartMobilePlatformPortalLogoInput {
  slug: string;
}
export interface StartMobilePlatformPortalLogoOutput {
  path: string;
  uploadUrl: string;
}
/** Pregătește încărcarea siglei unui portal: întoarce adresa la care telefonul trimite imaginea aleasă din galerie. Doar superadmin. */
export function startMobilePlatformPortalLogo(input: StartMobilePlatformPortalLogoInput): Promise<StartMobilePlatformPortalLogoOutput> {
  return api.post<StartMobilePlatformPortalLogoOutput>(`/api/public/mobile/platform/portal-tools/logo`, input);
}

export interface StartMobilePortalBulkInput {
  /**
   * @minItems 1
   * @maxItems 1000
   */
  propertyIds: string[];
  /**
   * @minItems 1
   * @maxItems 100
   */
  portals: {
    portalId: string;
    promoted?: boolean;
  }[];
  enabled: boolean;
  confirmed?: boolean;
}
export interface StartMobilePortalBulkOutput {
  started: boolean;
  message: string;
  jobIds: string[];
}
/** Pornește publicarea sau retragerea în grup prin coada site-ului, după confirmarea numerelor citite de server. */
export function startMobilePortalBulk(input: StartMobilePortalBulkInput): Promise<StartMobilePortalBulkOutput> {
  return api.post<StartMobilePortalBulkOutput>(`/api/public/mobile/portal-bulk`, input);
}

export interface StartMobilePromotionFileInput {
  id: string;
  kind: "png" | "jpeg";
}
export interface StartMobilePromotionFileOutput {
  path: string;
  uploadUrl: string;
}
/** Pregătește încărcarea posterului sau a unei fotografii pentru o postare: întoarce adresa la care telefonul trimite fișierul. */
export function startMobilePromotionFile(input: StartMobilePromotionFileInput): Promise<StartMobilePromotionFileOutput> {
  const { id, ...rest } = input;
  return api.post<StartMobilePromotionFileOutput>(`/api/public/mobile/properties/${encodeURIComponent(String(id))}/promotion/file`, rest);
}

export interface StartMobilePropertyDocumentInput {
  id: string;
  name: string;
}
export interface StartMobilePropertyDocumentOutput {
  path: string;
  uploadUrl: string;
}
/** Pregătește încărcarea unui document: întoarce adresa la care telefonul trimite fișierul. */
export function startMobilePropertyDocument(input: StartMobilePropertyDocumentInput): Promise<StartMobilePropertyDocumentOutput> {
  const { id, ...rest } = input;
  return api.post<StartMobilePropertyDocumentOutput>(`/api/public/mobile/properties/${encodeURIComponent(String(id))}/documents`, rest);
}

export interface StartMobilePropertyPhotoInput {
  id: string;
}
export interface StartMobilePropertyPhotoOutput {
  path: string;
  uploadUrl: string;
}
/** Pregătește încărcarea unei poze: întoarce adresa la care telefonul trimite fișierul JPEG. */
export function startMobilePropertyPhoto(input: StartMobilePropertyPhotoInput): Promise<StartMobilePropertyPhotoOutput> {
  const { id, ...rest } = input;
  return api.post<StartMobilePropertyPhotoOutput>(`/api/public/mobile/properties/${encodeURIComponent(String(id))}/photos`, rest);
}

export interface StartMobileRepublishInput {
  scope?: "mine" | "all";
  confirmed?: boolean;
}
export interface StartMobileRepublishOutput {
  batchId: string;
  message: string;
}
/** Pornește republicarea în fundal, după confirmarea numerelor de pe ecran. */
export function startMobileRepublish(input: StartMobileRepublishInput = {}): Promise<StartMobileRepublishOutput> {
  return api.post<StartMobileRepublishOutput>(`/api/public/mobile/portal-republish`, input);
}

export interface StartMobileStudioInput {
  requestId: string;
  kind: "photo_enhance" | "photo_video" | "marketing_image";
  prompt?: string;
  sourcePath?: string;
}
export interface StartMobileStudioOutput {
  item: {
    id: string;
    kind: string;
    kindLabel: string;
    video: boolean;
    prompt: string;
    running: boolean;
    done: boolean;
    statusLabel: string;
    tone: string;
    error: string | null;
    date: string;
    mine: boolean;
    canDelete: boolean;
    outputUrl: string | null;
    sourceUrl: string | null;
    compare: boolean;
  };
  message: string;
}
/** Pornește o generare Studio AI cu regulile, modelele și costul de pe site; aceeași cheie de cerere nu pornește și nu costă a doua oară. */
export function startMobileStudio(input: StartMobileStudioInput): Promise<StartMobileStudioOutput> {
  return api.post<StartMobileStudioOutput>(`/api/public/mobile/studio`, input);
}

export interface StartMobileStudioUploadOutput {
  path: string;
  uploadUrl: string;
}
/** Pregătește încărcarea fotografiei pentru Studio AI: întoarce adresa la care telefonul trimite fișierul. */
export function startMobileStudioUpload(): Promise<StartMobileStudioUploadOutput> {
  return api.post<StartMobileStudioUploadOutput>(`/api/public/mobile/studio/upload`);
}

export interface StartMobileTicketImageInput {
  ticketId: string;
  messageId: string;
  index: number;
}
export interface StartMobileTicketImageOutput {
  uploadUrl: string;
}
/** Pregătește încărcarea unei imagini pentru un mesaj încă netrimis al unui tichet: întoarce adresa la care telefonul trimite fișierul JPEG. */
export function startMobileTicketImage(input: StartMobileTicketImageInput): Promise<StartMobileTicketImageOutput> {
  return api.post<StartMobileTicketImageOutput>(`/api/public/mobile/tickets/upload`, input);
}

export interface StopMobileRepublishInput {
  batchId: string;
}
export interface StopMobileRepublishOutput {
  message: string;
}
/** Oprește restul unei republicări blocate. */
export function stopMobileRepublish(input: StopMobileRepublishInput): Promise<StopMobileRepublishOutput> {
  return api.delete<StopMobileRepublishOutput>(`/api/public/mobile/portal-republish` + "?input=" + encodeURIComponent(JSON.stringify(input)));
}

export interface SuggestMobileListingInput {
  id: string;
}
export interface SuggestMobileListingOutput {
  title: string | null;
  description: string | null;
  fields: {
    label: string;
    value: number;
    evidence: string;
  }[];
  questions: string[];
  price: {
    note: string;
    source: string;
  } | null;
}
/** Sugestii AI pentru anunț, cu aceleași verificări ca pe site; doar propuneri, nimic nu se salvează. */
export function suggestMobileListing(input: SuggestMobileListingInput): Promise<SuggestMobileListingOutput> {
  const { id, ...rest } = input;
  return api.post<SuggestMobileListingOutput>(`/api/public/mobile/properties/${encodeURIComponent(String(id))}/check`, rest);
}

export interface SummarizeMobileContactInput {
  id: string;
}
export interface SummarizeMobileContactOutput {
  summary: string;
}
/** Rezumatul AI al unui contact, alcătuit doar din propoziții existente în istoricul lui; nu schimbă nimic în fișă. */
export function summarizeMobileContact(input: SummarizeMobileContactInput): Promise<SummarizeMobileContactOutput> {
  const { id, ...rest } = input;
  return api.post<SummarizeMobileContactOutput>(`/api/public/mobile/contacts/${encodeURIComponent(String(id))}/summary`, rest);
}

export interface UnarchiveMobilePropertyInput {
  id: string;
}
export interface UnarchiveMobilePropertyOutput {
  status: string;
  message: string;
}
/** Readuce proprietatea în circulație, cu statusul dinaintea arhivării. */
export function unarchiveMobileProperty(input: UnarchiveMobilePropertyInput): Promise<UnarchiveMobilePropertyOutput> {
  const { id, ...rest } = input;
  return api.delete<UnarchiveMobilePropertyOutput>(`/api/public/mobile/properties/${encodeURIComponent(String(id))}/archive` + "?input=" + encodeURIComponent(JSON.stringify(rest)));
}

export interface UpdateMobileActivityInput {
  kind?: "call" | "meeting" | "viewing" | "task" | "email" | "followup" | "note";
  title?: string;
  description?: string;
  at?: string;
  durationMinutes?: number;
  status?: "planned" | "done" | "cancelled";
  assignedTo?: string | null;
  propertyId?: string | null;
  leadId?: string | null;
  contactId?: string | null;
  requestId?: string | null;
  id: string;
}
export interface UpdateMobileActivityOutput {
  id: string;
  kind: "call" | "meeting" | "viewing" | "task" | "email" | "followup" | "note" | "__unknown__";
  title: string;
  description: string;
  at: string;
  durationMinutes: number;
  status: "planned" | "done" | "cancelled" | "__unknown__";
  assignedTo: {
    id: string;
    name: string;
  } | null;
  property: {
    id: string;
    title: string;
  } | null;
  lead: {
    id: string;
    name: string;
    phone: string | null;
  } | null;
  contact: {
    id: string;
    name: string;
    phone: string | null;
  } | null;
  request: {
    id: string;
    title: string;
  } | null;
}
/** Schimbă o activitate: doar câmpurile trimise (stare, reprogramare, titlu…). */
export function updateMobileActivity(input: UpdateMobileActivityInput): Promise<UpdateMobileActivityOutput> {
  const { id, ...rest } = input;
  return api.patch<UpdateMobileActivityOutput>(`/api/public/mobile/activities/${encodeURIComponent(String(id))}`, rest).then((data) => _knownEnums(data, {"props":{"kind":{"enum":["call","meeting","viewing","task","email","followup","note"]},"status":{"enum":["planned","done","cancelled"]}}}) as UpdateMobileActivityOutput);
}

export interface UpdateMobileContactInput {
  firstName?: string;
  lastName?: string;
  type?: "owner" | "buyer" | "tenant" | "investor" | "agent" | "partner" | "developer" | "company";
  phone?: string;
  email?: string;
  company?: string;
  source?: string;
  notes?: string;
  consent?: boolean;
  consentMethod?: "verbal" | "scris" | "email" | "formular pe site";
  id: string;
}
export interface UpdateMobileContactOutput {
  id: string;
  name: string;
  type: "owner" | "buyer" | "tenant" | "investor" | "agent" | "partner" | "developer" | "company" | "__unknown__";
  phone: string | null;
  email: string | null;
  company: string | null;
  consent: boolean;
  firstName: string;
  lastName: string;
  source: string | null;
  notes: string;
  consentMethod: string | null;
  consentAt: string | null;
  createdAt: string;
  requests: {
    id: string;
    title: string;
    kind: "buy" | "rent" | "invest" | "__unknown__";
    propertyType: string | null;
    budgetMin: number | null;
    budgetMax: number | null;
    currency: string;
    cities: string[];
    areas: string[];
    roomsMin: number | null;
    roomsMax: number | null;
    status: string;
    priority: string;
    contact: {
      id: string;
      name: string;
      phone: string | null;
    } | null;
    createdAt: string;
  }[];
}
/** Schimbă datele unui contact; acordul se trimite doar când se schimbă. */
export function updateMobileContact(input: UpdateMobileContactInput): Promise<UpdateMobileContactOutput> {
  const { id, ...rest } = input;
  return api.patch<UpdateMobileContactOutput>(`/api/public/mobile/contacts/${encodeURIComponent(String(id))}`, rest).then((data) => _knownEnums(data, {"props":{"type":{"enum":["owner","buyer","tenant","investor","agent","partner","developer","company"]},"requests":{"items":{"props":{"kind":{"enum":["buy","rent","invest"]}}}}}}) as UpdateMobileContactOutput);
}

export interface UpdateMobileContractInventoryInput {
  id: string;
  /**
   * @maxItems 100
   */
  items: {
    name: string;
    quantity: number;
    condition: string;
    notes: string;
  }[];
}
export interface UpdateMobileContractInventoryOutput {
  ok: boolean;
}
/** Salvează inventarul unui contract în lucru, după regula de pe site: doar cât contractul e ciornă și are anexa de inventar. */
export function updateMobileContractInventory(input: UpdateMobileContractInventoryInput): Promise<UpdateMobileContractInventoryOutput> {
  const { id, ...rest } = input;
  return api.put<UpdateMobileContractInventoryOutput>(`/api/public/mobile/contracts/${encodeURIComponent(String(id))}/inventory`, rest);
}

export interface UpdateMobileDevelopmentInput {
  id: string;
  form: {
    name?: string;
    developerName?: string;
    developerWebsite?: string;
    developerPhone?: string;
    developerEmail?: string;
    status?: string;
    constructionStage?: string;
    deliveryDate?: string;
    description?: string;
    district?: string;
    buildingsCount?: string;
    floorsCount?: string;
    totalUnits?: string;
    priceFrom?: string;
    priceTo?: string;
    currency?: string;
  };
}
export interface UpdateMobileDevelopmentOutput {
  id: string;
  name: string;
  developer: string | null;
  place: string | null;
  stage: string | null;
  delivery: string | null;
  activeUnits: number;
  totalUnits: number;
  price: string | null;
  agent: string | null;
  status: string;
  statusLabel: string;
  photoUrl: string | null;
  description: string | null;
  rows: {
    label: string;
    value: string;
  }[];
  photos: {
    id: string;
    url: string;
  }[];
  canEdit: boolean;
  form: {
    name: string;
    developerName: string;
    developerWebsite: string;
    developerPhone: string;
    developerEmail: string;
    status: string;
    constructionStage: string;
    deliveryDate: string;
    description: string;
    district: string;
    buildingsCount: string;
    floorsCount: string;
    totalUnits: string;
    priceFrom: string;
    priceTo: string;
    currency: string;
  } | null;
  choices: {
    statuses: {
      key: string;
      label: string;
    }[];
    stages: string[];
    currencies: string[];
  };
  webNote: string;
  allocation: {
    id: string;
    title: string;
    running: boolean;
    failed: boolean;
    processed: number;
    total: number;
    line: string;
    error: string | null;
    details: string[];
  } | null;
  unitOperation: {
    id: string;
    title: string;
    running: boolean;
    failed: boolean;
    processed: number;
    total: number;
    line: string;
    error: string | null;
    details: string[];
  } | null;
}
/** Salvează datele principale ale ansamblului, cu verificările formularului de pe site. */
export function updateMobileDevelopment(input: UpdateMobileDevelopmentInput): Promise<UpdateMobileDevelopmentOutput> {
  const { id, ...rest } = input;
  return api.post<UpdateMobileDevelopmentOutput>(`/api/public/mobile/developments/${encodeURIComponent(String(id))}`, rest);
}

export interface UpdateMobilePropertyInput {
  title: string;
  propertyType: "apartment" | "studio" | "house" | "land" | "commercial" | "office" | "industrial";
  forSale: boolean;
  forRent: boolean;
  salePrice: number | null;
  saleCurrency: "EUR" | "RON" | "USD";
  rentPrice: number | null;
  rentCurrency: "EUR" | "RON" | "USD";
  pricePlusVat?: boolean;
  rooms: number | null;
  bathrooms: number | null;
  usableSurface: number | null;
  landSurface: number | null;
  floorLabel: string | null;
  floor: number | null;
  buildingFloors: number | null;
  buildYear: number | null;
  locality: {
    name: string;
    county: string;
    sirutaCode: number | null;
    uatSirutaCode: number | null;
    countySirutaCode: number | null;
  } | null;
  district: string;
  address: string;
  description: string;
  internalNotes: string;
  ownerContactId: string | null;
  commission: string;
  landType: string | null;
  streetFrontage: number | null;
  streetSurface: string | null;
  id: string;
}
export interface UpdateMobilePropertyOutput {
  id: string;
}
/** Salvează formularul unei proprietăți; agentul responsabil și statusul nu se schimbă de aici. */
export function updateMobileProperty(input: UpdateMobilePropertyInput): Promise<UpdateMobilePropertyOutput> {
  const { id, ...rest } = input;
  return api.patch<UpdateMobilePropertyOutput>(`/api/public/mobile/properties/${encodeURIComponent(String(id))}`, rest);
}

export interface UpdateMobileRequestInput {
  title?: string;
  kind?: "buy" | "rent" | "invest";
  contactId?: string | null;
  propertyType?: string | null;
  budgetMin?: number | null;
  budgetMax?: number | null;
  currency?: "EUR" | "RON" | "USD";
  /**
   * @maxItems 20
   */
  cities?: string[];
  /**
   * @maxItems 40
   */
  areas?: string[];
  roomsMin?: number | null;
  roomsMax?: number | null;
  surfaceMin?: number | null;
  furnished?: boolean;
  wantsParking?: boolean;
  wantsBalcony?: boolean;
  priority?: "low" | "medium" | "high";
  status?: "new" | "active" | "working" | "paused" | "solved" | "lost";
  notes?: string;
  id: string;
}
export interface UpdateMobileRequestOutput {
  id: string;
  title: string;
  kind: "buy" | "rent" | "invest" | "__unknown__";
  propertyType: string | null;
  budgetMin: number | null;
  budgetMax: number | null;
  currency: string;
  cities: string[];
  areas: string[];
  roomsMin: number | null;
  roomsMax: number | null;
  status: string;
  priority: string;
  contact: {
    id: string;
    name: string;
    phone: string | null;
  } | null;
  createdAt: string;
  surfaceMin: number | null;
  floorPreference: string | null;
  furnished: boolean;
  wantsParking: boolean;
  wantsBalcony: boolean;
  features: string[];
  term: string | null;
  source: string | null;
  notes: string;
}
/** Schimbă o cerere: criterii, stare sau prioritate. */
export function updateMobileRequest(input: UpdateMobileRequestInput): Promise<UpdateMobileRequestOutput> {
  const { id, ...rest } = input;
  return api.patch<UpdateMobileRequestOutput>(`/api/public/mobile/requests/${encodeURIComponent(String(id))}`, rest).then((data) => _knownEnums(data, {"props":{"kind":{"enum":["buy","rent","invest"]}}}) as UpdateMobileRequestOutput);
}
