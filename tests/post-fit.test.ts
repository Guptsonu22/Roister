import { describe, expect, it } from "vitest";
import { PERSONAL_EMAIL_PROVIDERS } from "@/lib/constants";
import {
  checkEmailDomainMatch,
  checkPersonalEmail,
  cleanCompanyName,
  cleanPersonName,
  evaluateLeadPostFit,
} from "@/lib/pipeline/post-fit";

describe("Personal Email & Domain Matching Rules (Assignment PDF)", () => {
  it("excludes all 13 listed personal email providers unless company domain matches", () => {
    expect(PERSONAL_EMAIL_PROVIDERS).toHaveLength(13);

    for (const provider of PERSONAL_EMAIL_PROVIDERS) {
      const blocked = checkPersonalEmail(provider, "acme.com");
      expect(blocked.passed).toBe(false);

      const allowed = checkPersonalEmail(provider, provider);
      expect(allowed.passed).toBe(true);
      expect(allowed.exceptionApplied).toBe(true);
    }
  });

  it("matches exact PDF domain examples accurately", () => {
    // jane@gmail.com + acme.com = Drop
    const r1 = evaluateLeadPostFit({
      email: "jane@gmail.com",
      emailNormalized: "jane@gmail.com",
      firstName: "Jane",
      lastName: "Doe",
      fullName: "Jane Doe",
      companyName: "Acme Inc",
      companyDomain: "acme.com",
      companyWebsite: "https://acme.com",
      companyFit: "FIT",
      titleFit: "FIT",
    });
    expect(r1.postFitStatus).toBe("DROPPED_PERSONAL_EMAIL");
    expect(r1.qualified).toBe(false);

    // jane@gmail.com + gmail.com = Keep
    const r2 = evaluateLeadPostFit({
      email: "jane@gmail.com",
      emailNormalized: "jane@gmail.com",
      firstName: "Jane",
      lastName: "Doe",
      fullName: "Jane Doe",
      companyName: "Gmail",
      companyDomain: "gmail.com",
      companyWebsite: "https://gmail.com",
      companyFit: "FIT",
      titleFit: "FIT",
    });
    expect(r2.postFitStatus).toBe("PASSED");
    expect(r2.qualified).toBe(true);

    // lee@otherco.com + acme.com = Drop
    const r3 = evaluateLeadPostFit({
      email: "lee@otherco.com",
      emailNormalized: "lee@otherco.com",
      firstName: "Lee",
      lastName: "Test",
      fullName: "Lee Test",
      companyName: "Acme Inc",
      companyDomain: "acme.com",
      companyWebsite: "https://acme.com",
      companyFit: "FIT",
      titleFit: "FIT",
    });
    expect(r3.postFitStatus).toBe("DROPPED_DOMAIN_MISMATCH");
    expect(r3.qualified).toBe(false);

    // pat@acme.io + acme.com = Keep
    const r4 = evaluateLeadPostFit({
      email: "pat@acme.io",
      emailNormalized: "pat@acme.io",
      firstName: "Pat",
      lastName: "Test",
      fullName: "Pat Test",
      companyName: "Acme Inc",
      companyDomain: "acme.com",
      companyWebsite: "https://acme.com",
      companyFit: "FIT",
      titleFit: "FIT",
    });
    expect(r4.postFitStatus).toBe("PASSED");
    expect(r4.qualified).toBe(true);

    // john@acme.com + acme.com = Keep
    const r5 = evaluateLeadPostFit({
      email: "john@acme.com",
      emailNormalized: "john@acme.com",
      firstName: "John",
      lastName: "Test",
      fullName: "John Test",
      companyName: "Acme Inc",
      companyDomain: "acme.com",
      companyWebsite: "https://acme.com",
      companyFit: "FIT",
      titleFit: "FIT",
    });
    expect(r5.postFitStatus).toBe("PASSED");
    expect(r5.qualified).toBe(true);
  });

  it("handles multi-part ccTLDs and avoids unreliable fuzzy matches", () => {
    expect(checkEmailDomainMatch("alice@acme.co.uk", "acme.com").matched).toBe(
      true
    );
    expect(checkEmailDomainMatch("alice@us.acme.com", "acme.com").matched).toBe(
      true
    );
    expect(
      checkEmailDomainMatch("alice@acmecorp.com", "acme.com").matched
    ).toBe(false);
    expect(checkEmailDomainMatch("alice@acme.com", null).matched).toBe(false);
  });
});

describe("Name Cleaning Rules (Assignment PDF)", () => {
  it("matches all assignment person name examples", () => {
    expect(cleanPersonName("Dr. Mary Ann")).toBe("Mary");
    expect(cleanPersonName("Jane Smith")).toBe("Jane Smith");
    expect(cleanPersonName("Dr. Jane")).toBe("Jane");
    expect(cleanPersonName("Prof. John")).toBe("John");
    expect(cleanPersonName("Professor Elena Rostova")).toBe("Elena");
    expect(cleanPersonName("Mr. Robert")).toBe("Robert");
    expect(cleanPersonName("Mrs. Clara Oswald")).toBe("Clara");
    expect(cleanPersonName("Ms Sarah Jenkins")).toBe("Sarah");
    expect(cleanPersonName("Miss Emily")).toBe("Emily");
    expect(cleanPersonName("Sir Arthur Conan")).toBe("Arthur");
    expect(cleanPersonName("🚀 Alex Mercer")).toBe("Alex");
    expect(cleanPersonName("Jane ★")).toBe("Jane");
    expect(cleanPersonName("Dr, Mary Ann")).toBe("Mary");
    expect(cleanPersonName("Prof John™")).toBe("John");
    expect(cleanPersonName("לימור")).toBe("לימור");
    expect(cleanPersonName("Christian Ochoa Guillén")).toBe("Christian Ochoa Guillén");
  });
});

describe("Company Name Cleaning Rules (Assignment PDF)", () => {
  it("matches all assignment company name examples and edge cases", () => {
    expect(
      cleanCompanyName("Forceget Supply Chain Logistics - Powered by AI")
    ).toBe("Forceget Supply Chain Logistics");
    expect(cleanCompanyName("TFWW, Inc (TForce Worldwide)")).toBe(
      "TForce Worldwide"
    );
    expect(cleanCompanyName("Golden Star Technology Inc (GST)")).toBe(
      "Golden Star Technology"
    );
    expect(cleanCompanyName("ITS - Internet Travel Solutions")).toBe(
      "ITS - Internet Travel Solutions"
    );
    expect(cleanCompanyName("Acme Pvt. Ltd.")).toBe("Acme");
    expect(cleanCompanyName("Acme Inc")).toBe("Acme");
    expect(cleanCompanyName("Northwind LLC")).toBe("Northwind");
    expect(cleanCompanyName("Example Ltd.")).toBe("Example");
    expect(cleanCompanyName("Global Tech Pte Ltd")).toBe("Global Tech");
    expect(cleanCompanyName("Pacific Trading Co., Ltd.")).toBe(
      "Pacific Trading"
    );
    expect(cleanCompanyName("Legal Partners LLP")).toBe("Legal Partners");
    expect(cleanCompanyName("Automated Logistics Systems, LLC.")).toBe(
      "Automated Logistics Systems"
    );
    expect(cleanCompanyName("Example (UK) Ltd.")).toBe("Example");
  });
});
