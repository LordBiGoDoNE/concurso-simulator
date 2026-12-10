package br.com.concursosimulator.examdiagnosis.web;

import br.com.concursosimulator.examdiagnosis.application.ExamNotebookFailure;
import br.com.concursosimulator.examdiagnosis.application.StudyPlanFailure;
import br.com.concursosimulator.examdiagnosis.application.TakenExamFailure;
import br.com.concursosimulator.examdiagnosis.application.port.TakenExamPackageReader;
import br.com.concursosimulator.shared.failure.TransientFailures;
import br.com.concursosimulator.shared.web.ApiError;
import br.com.concursosimulator.shared.web.ApiErrors;
import br.com.concursosimulator.shared.web.InvalidRequest;
import java.util.UUID;
import org.springframework.dao.DataAccessException;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.transaction.TransactionException;
import org.springframework.web.HttpMediaTypeNotSupportedException;
import org.springframework.web.bind.annotation.*;

/**
 * Contrato de erro das provas realizadas, das questões de provas, do caderno e do plano: exceções nomeadas decidem o
 * status; o resto é 500 sem eco. Nenhuma resposta repete trecho do pacote, mensagem de exceção ou SQL.
 */
@RestControllerAdvice(
        assignableTypes = {TakenExamController.class, ExamQuestionController.class, ExamStudyController.class})
public class ExamFailureAdvice {
    private static final org.slf4j.Logger LOG = org.slf4j.LoggerFactory.getLogger(ExamFailureAdvice.class);

    /** Prova, questão ou imagem inexistente ou de outro dono, indistinguíveis. */
    static final class NotFound extends RuntimeException {
        NotFound() {
            super("Recurso não encontrado", null, false, false);
        }
    }

    @ExceptionHandler({
        InvalidRequest.class,
        HttpMessageNotReadableException.class,
        org.springframework.beans.TypeMismatchException.class
    })
    public ResponseEntity<ApiError> invalid() {
        return ApiErrors.of(400, "INVALID_REQUEST");
    }

    @ExceptionHandler(TakenExamPackageReader.InvalidPackage.class)
    public ResponseEntity<ExamContracts.PackageRejection> invalidPackage(TakenExamPackageReader.InvalidPackage e) {
        return ApiErrors.with(
                400,
                new ExamContracts.PackageRejection("INVALID_PACKAGE", e.reason().name()));
    }

    @ExceptionHandler(TakenExamBodyAdvice.TooLarge.class)
    public ResponseEntity<ApiError> tooLarge() {
        return ApiErrors.of(413, "REQUEST_TOO_LARGE");
    }

    @ExceptionHandler(NotFound.class)
    public ResponseEntity<ApiError> absent() {
        return ApiErrors.of(404, "NOT_FOUND");
    }

    /** Corpo JSON das novas tentativas; a importação já responde 415 no filtro de limites, antes do controller. */
    @ExceptionHandler(HttpMediaTypeNotSupportedException.class)
    public ResponseEntity<ApiError> unsupportedMediaType() {
        return ApiErrors.of(415, "UNSUPPORTED_MEDIA_TYPE");
    }

    @ExceptionHandler(ExamNotebookFailure.class)
    public ResponseEntity<ApiError> notebook(ExamNotebookFailure e) {
        return switch (e.code()) {
            case NOT_FOUND -> absent();
            case INVALID_ANSWER -> invalid();
            case QUESTION_VOIDED -> ApiErrors.of(409, "QUESTION_VOIDED");
            case OPERATION_CONFLICT -> ApiErrors.of(409, "CONFLICT");
        };
    }

    @ExceptionHandler(StudyPlanFailure.class)
    public ResponseEntity<ApiError> plan(StudyPlanFailure e) {
        return switch (e.code()) {
            case INVALID_INPUT -> invalid();
            case NO_EXAM_DATA -> ApiErrors.of(409, "NO_EXAM_DATA");
        };
    }

    @ExceptionHandler(TakenExamFailure.class)
    public ResponseEntity<ExamContracts.ImportConflict> conflict(TakenExamFailure e) {
        var code = ApiErrors.requireCode(e.code().name());
        return ApiErrors.with(
                409,
                new ExamContracts.ImportConflict(
                        code, e.code() == TakenExamFailure.Code.CATALOG_CONFLICT ? e.details() : null));
    }

    /** Banco/transação: 503 só para indisponibilidade transitória; integridade e uso inválido são 500. */
    @ExceptionHandler({DataAccessException.class, TransactionException.class})
    public ResponseEntity<ApiError> data(RuntimeException failure) {
        if (TransientFailures.transientCause(failure)) return ApiErrors.of(503, "UNAVAILABLE");
        return unexpected(failure);
    }

    @ExceptionHandler(RuntimeException.class)
    public ResponseEntity<ApiError> unexpected(RuntimeException failure) {
        LOG.error("Falha não tratada nas provas realizadas correlationId={}", UUID.randomUUID(), failure);
        return ApiErrors.of(500, "INTERNAL_ERROR");
    }
}
