package br.com.concursosimulator.examdiagnosis.domain;

/**
 * Foto de uma página de origem da questão (D3): a fonte da verdade da transcrição. Liga a questão à foto pelo SHA-256;
 * os bytes ficam em {@link PagePhoto}.
 */
public record SourcePhoto(int page, String sha256) {
    public SourcePhoto {
        ExamQuestion.requirePage(page);
        sha256 = TextRules.sha256(sha256);
    }

    /** Texto alternativo da foto, derivado da página (a foto não traz descrição no pacote). */
    public String description() {
        return "Foto da página " + page + " da prova";
    }
}
