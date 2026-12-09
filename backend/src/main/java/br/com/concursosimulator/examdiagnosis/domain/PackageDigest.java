package br.com.concursosimulator.examdiagnosis.domain;

/** SHA-256 hexadecimal do JSON canônico do pacote (D3). */
public record PackageDigest(String value) {
    public PackageDigest {
        value = TextRules.sha256(value);
    }
}
