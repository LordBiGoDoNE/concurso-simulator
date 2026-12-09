package br.com.concursosimulator.examdiagnosis.domain;

/** Referência a uma imagem do pacote, com descrição acessível obrigatória. */
public record ImageRef(String sha256, String description) {
    public static final int DESCRIPTION_MAX = 2_000;

    public ImageRef {
        sha256 = TextRules.sha256(sha256);
        description = TextRules.required(description, DESCRIPTION_MAX, "Descrição da imagem");
    }
}
