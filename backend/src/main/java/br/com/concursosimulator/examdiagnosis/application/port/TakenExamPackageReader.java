package br.com.concursosimulator.examdiagnosis.application.port;

import br.com.concursosimulator.examdiagnosis.application.TakenExamPackage;

/** Lê e valida o corpo inteiro do pacote antes de qualquer gravação (D3). */
public interface TakenExamPackageReader {
    /** Corpo máximo do pacote (D3): o adaptador HTTP e o leitor usam o mesmo limite. */
    int MAX_BODY_BYTES = 12 * 1024 * 1024;

    /** @throws InvalidPackage com um motivo genérico; o detalhe não é exposto. */
    TakenExamPackage read(byte[] body);

    enum Reason {
        TOO_LARGE,
        MALFORMED_JSON,
        UNEXPECTED_STRUCTURE,
        INVALID_CONTENT,
        MARKUP,
        INVALID_IMAGE,
        OUTCOME_MISMATCH
    }

    final class InvalidPackage extends RuntimeException {
        private final Reason reason;

        public InvalidPackage(Reason reason) {
            super("Pacote inválido: " + reason, null, false, false);
            this.reason = reason;
        }

        public Reason reason() {
            return reason;
        }
    }
}
