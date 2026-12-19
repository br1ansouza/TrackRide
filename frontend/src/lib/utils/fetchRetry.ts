interface RetryOptions {
	retries?: number;
	delayMs?: number;
	label?: string;
}

const RETRYABLE_CLIENT_STATUSES = [408, 425, 429];

function worthRetrying(status: number): boolean {
	return status >= 500 || RETRYABLE_CLIENT_STATUSES.includes(status);
}

export async function fetchWithRetry(
	input: string,
	init: RequestInit = {},
	{ retries = 2, delayMs = 1000, label = 'fetch' }: RetryOptions = {}
): Promise<Response | null> {
	for (let attempt = 0; attempt <= retries; attempt++) {
		try {
			if (init.signal?.aborted) return null;
			const timeout = AbortSignal.timeout(10000);
			const response = await fetch(input, {
				...init,
				signal: init.signal ? AbortSignal.any([init.signal, timeout]) : timeout
			});
			if (response.ok) return response;
			console.error(`${label} respondeu ${response.status} (tentativa ${attempt + 1})`);
			if (!worthRetrying(response.status)) return null;
		} catch (error) {
			console.error(`${label} falhou (tentativa ${attempt + 1}):`, error);
		}
		if (attempt < retries)
			await new Promise((resolve) => setTimeout(resolve, delayMs * (attempt + 1)));
	}
	return null;
}
