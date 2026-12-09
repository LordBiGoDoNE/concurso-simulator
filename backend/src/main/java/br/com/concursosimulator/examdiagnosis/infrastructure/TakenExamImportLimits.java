package br.com.concursosimulator.examdiagnosis.infrastructure;

import br.com.concursosimulator.examdiagnosis.application.port.TakenExamPackageReader;
import br.com.concursosimulator.shared.infrastructure.http.JsonRejection;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.Optional;
import java.util.concurrent.Semaphore;
import org.springframework.http.MediaType;
import org.springframework.web.filter.OncePerRequestFilter;

/**
 * Limites técnicos de {@code POST /api/v1/me/taken-exams} (D9). Registrado depois da cadeia de segurança
 * ({@link TakenExamImportLimitsConfiguration}): visitante, sessão expirada, conta inativa e CSRF já foram recusados
 * com 401/403 antes deste filtro. Não decide identidade, posse nem conteúdo do pacote.
 *
 * <ul>
 *   <li>415 {@code UNSUPPORTED_MEDIA_TYPE}: tipo diferente de {@code application/json} com charset ausente ou UTF-8;
 *   <li>415 {@code UNSUPPORTED_CONTENT_ENCODING}: corpo comprimido;
 *   <li>413 {@code REQUEST_TOO_LARGE}: {@code Content-Length} acima do limite (sem cabeçalho, o body advice do
 *       adaptador web recusa ao ler);
 *   <li>429 {@code IMPORT_BUSY} com {@code Retry-After}: acima das importações simultâneas da instância.
 * </ul>
 */
public final class TakenExamImportLimits extends OncePerRequestFilter {
    private final String path;
    private final Semaphore capacity;

    public TakenExamImportLimits(String path, int concurrentImports) {
        this.path = path;
        this.capacity = new Semaphore(concurrentImports);
    }

    @Override
    protected boolean shouldNotFilter(HttpServletRequest request) {
        return !"POST".equals(request.getMethod()) || !path.equals(request.getServletPath());
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        if (!jsonUtf8(request.getContentType())) {
            JsonRejection.write(response, 415, "UNSUPPORTED_MEDIA_TYPE");
            return;
        }
        if (!"identity"
                .equalsIgnoreCase(Optional.ofNullable(request.getHeader("Content-Encoding"))
                        .orElse("identity")
                        .trim())) {
            JsonRejection.write(response, 415, "UNSUPPORTED_CONTENT_ENCODING");
            return;
        }
        if (request.getContentLengthLong() > TakenExamPackageReader.MAX_BODY_BYTES) {
            JsonRejection.write(response, 413, "REQUEST_TOO_LARGE");
            return;
        }
        if (!capacity.tryAcquire()) {
            response.setHeader("Retry-After", "1");
            JsonRejection.write(response, 429, "IMPORT_BUSY");
            return;
        }
        try {
            chain.doFilter(request, response);
        } finally {
            capacity.release();
        }
    }

    private static boolean jsonUtf8(String contentType) {
        if (contentType == null) return false;
        try {
            var type = MediaType.parseMediaType(contentType);
            return "application".equals(type.getType())
                    && "json".equals(type.getSubtype())
                    && (type.getCharset() == null || StandardCharsets.UTF_8.equals(type.getCharset()));
        } catch (IllegalArgumentException invalid) {
            return false;
        }
    }
}
