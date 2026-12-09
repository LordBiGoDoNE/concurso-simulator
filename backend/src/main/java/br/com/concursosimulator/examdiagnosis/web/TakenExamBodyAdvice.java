package br.com.concursosimulator.examdiagnosis.web;

import br.com.concursosimulator.examdiagnosis.application.port.TakenExamPackageReader;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.lang.reflect.Type;
import org.springframework.core.MethodParameter;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpInputMessage;
import org.springframework.http.converter.HttpMessageConverter;
import org.springframework.web.bind.annotation.ControllerAdvice;
import org.springframework.web.servlet.mvc.method.annotation.RequestBodyAdviceAdapter;

/**
 * Limita a leitura do corpo da importação a {@link TakenExamPackageReader#MAX_BODY_BYTES}, inclusive sem
 * {@code Content-Length} (corpo em chunks): lê no máximo o limite mais um byte e recusa com 413. A gramática e o
 * conteúdo do pacote são validados pelo leitor da aplicação, não aqui.
 */
@ControllerAdvice(assignableTypes = TakenExamController.class)
public class TakenExamBodyAdvice extends RequestBodyAdviceAdapter {
    /** Corpo acima do limite; vira 413 {@code REQUEST_TOO_LARGE} em {@link ExamFailureAdvice}. */
    public static final class TooLarge extends RuntimeException {
        TooLarge() {
            super("Corpo acima do limite", null, false, false);
        }
    }

    @Override
    public boolean supports(
            MethodParameter parameter, Type target, Class<? extends HttpMessageConverter<?>> converter) {
        return parameter.getParameterType() == byte[].class;
    }

    @Override
    public HttpInputMessage beforeBodyRead(
            HttpInputMessage input,
            MethodParameter parameter,
            Type type,
            Class<? extends HttpMessageConverter<?>> converter)
            throws IOException {
        var bytes = input.getBody().readNBytes(TakenExamPackageReader.MAX_BODY_BYTES + 1);
        if (bytes.length > TakenExamPackageReader.MAX_BODY_BYTES) throw new TooLarge();
        return new HttpInputMessage() {
            @Override
            public InputStream getBody() {
                return new ByteArrayInputStream(bytes);
            }

            @Override
            public HttpHeaders getHeaders() {
                return input.getHeaders();
            }
        };
    }
}
